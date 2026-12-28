// Which whole numbers the vector plane's axes print on a plane this size. In large text on a small phone "−5−4−3" ran
// together and the y-axis −1 stood against an x-axis number; there they give way evenly. Pure, so
// scripts/check-boards.mjs checks it. A number whose minus is covered is left out as well. Design and reasoning: decision
// 0037.
import { MIN_NUMBER_GAP, numberTextWidth, xNumbersWithRoom, yNumbersWithRoom } from '../boardScale.ts';
import { axisNumberBoxes, boxesOverlap, obstacleHitsBox, unitsPerPixel, type LabelBox, type Obstacle } from './labelLayout.ts';
import { VIEW_LIMIT, VIEW_PADDING, numberText } from './model.ts';
import type { Axis } from './state.ts';

/** The numbers inside the view. */
const WHOLE_NUMBERS: readonly number[] = Array.from({ length: 2 * VIEW_LIMIT + 1 }, (_, index) => index - VIEW_LIMIT).filter((n) => n !== 0);
// The numbers as drawn, in base px (measured in Edge on 2026-12-27).
/** How far under the x-axis its numbers end. */
const X_NUMBERS_BOTTOM = 20;
/** How far a y-axis number reaches above its value. */
const Y_NUMBER_RISE = 5;
/** How far right of the y-axis its numbers start. */
const Y_NUMBER_INSET = 5;

/** The numbers each axis prints on a plane `planeSize` base px wide. */
export function axisNumbersWithRoom(planeSize: number): { x: readonly number[]; y: readonly number[] } {
	const unitsPerPixel = (2 * (VIEW_LIMIT + VIEW_PADDING)) / planeSize;
	const x = xNumbersWithRoom(WHOLE_NUMBERS, 1, unitsPerPixel, numberText);
	const firstRight = x.find((n) => n > 0);
	const clearsXNumbers = (n: number): boolean => {
		const besideThem = n < 0 && -n / unitsPerPixel - Y_NUMBER_RISE < X_NUMBERS_BOTTOM;
		if (!besideThem || firstRight === undefined) return true;
		const left = firstRight / unitsPerPixel - numberTextWidth(numberText(firstRight)) / 2;
		return left - (Y_NUMBER_INSET + numberTextWidth(numberText(n))) >= MIN_NUMBER_GAP;
	};
	return { x, y: yNumbersWithRoom(WHOLE_NUMBERS, 1, unitsPerPixel, clearsXNumbers) };
}

/** Whether an axis prints n. Mafs also asks about numbers just past the view: they stay unless their axis is thinned. */
export function axisNumberTest(planeSize: number): (axis: 'x' | 'y', n: number) => boolean {
	const shown = axisNumbersWithRoom(planeSize);
	return (axis, n) => shown[axis].length === WHOLE_NUMBERS.length || shown[axis].includes(n);
}

export interface AxisNumber {
	axis: Axis;
	n: number;
}

/** The numbers written on the axes, in axisNumberBoxes' order: each value on the x-axis, then on the y-axis. */
export const AXIS_NUMBERS: readonly AxisNumber[] = WHOLE_NUMBERS.flatMap((n): AxisNumber[] => [{ axis: 'x', n }, { axis: 'y', n }]);

/**
 * The stroke of a minus sign in an axis number as drawn, in px: how far into the number's box it starts, and its length.
 * Marks count with 2 px of air (labelLayout.ts), so it has no height here: a stroke that is only touched stays readable.
 */
const MINUS_INSET_PX = 3;
const MINUS_LENGTH_PX = 7.4;
/** How far under the x-axis, and under its own value beside the y-axis, a number's digits have their middle, in px. */
const X_NUMBER_MIDDLE_PX = 14;
const Y_NUMBER_MIDDLE_PX = 1;

/**
 * The negative numbers whose minus lies under one of these marks or names, which the plane leaves out: "−2" without its
 * minus reads as 2. A line across the digits alone leaves them readable.
 */
export function numbersWithoutMinus(marks: readonly Obstacle[], names: readonly LabelBox[], planeSize: number): readonly AxisNumber[] {
	const pixel = unitsPerPixel(planeSize);
	const boxes = axisNumberBoxes(planeSize);
	return AXIS_NUMBERS.filter(({ axis, n }, at) => {
		if (n > 0) return false;
		const middle = axis === 'x' ? -X_NUMBER_MIDDLE_PX * pixel : n - Y_NUMBER_MIDDLE_PX * pixel;
		const left = boxes[at].left + MINUS_INSET_PX * pixel;
		const minus = { left, right: left + MINUS_LENGTH_PX * pixel, bottom: middle, top: middle };
		return marks.some((mark) => obstacleHitsBox(mark, minus)) || names.some((name) => boxesOverlap(name, minus));
	});
}
