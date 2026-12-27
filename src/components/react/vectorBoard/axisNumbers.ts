// Which whole numbers the vector plane's axes print on a plane this size. In large text on a small phone "−5−4−3" ran
// together and the y-axis −1 stood against an x-axis number; there they give way evenly. Pure, so
// scripts/check-boards.mjs checks it. Design and reasoning: decision 0037.
import { MIN_NUMBER_GAP, numberTextWidth, xNumbersWithRoom, yNumbersWithRoom } from '../boardScale.ts';
import { VIEW_LIMIT, VIEW_PADDING, numberText } from './model.ts';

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
