// The label layouts of FunctionCurve and VectorBoard2D measure text, dots and clearances in px calibrated at the base
// font sizes. On a scaled board (useBoardScale, decision 0025) every one of those px grows by the same factor, so the
// layouts run at the plane's base size and the text is drawn at its base size × scale: the labels land on the same
// grid positions at every scale. Pure, so scripts/check-boards.mjs checks the boards' own call.

/** The size, in base px, at which a plane's label layout runs: the drawn size divided by the board scale. */
export function layoutPlaneSize(planeSize: number, scale: number): number {
	if (!(planeSize > 0)) throw new Error(`layoutPlaneSize: the plane must be wider than 0px, got ${planeSize}.`);
	if (!(scale > 0)) throw new Error(`layoutPlaneSize: the board scale must be positive, got ${scale}.`);
	return planeSize / scale;
}

/** The base size of Mafs' axis numbers, which every width below is for. Smaller numbers pass their plane's scale in proportion. */
export const AXIS_TEXT_SIZE = 18;
/**
 * Mafs' axis numbers as drawn, in base px (measured in Edge on 2026-12-27): a digit or minus sign is 11.4
 * wide and a decimal point or comma 4.2; a digit is 12 tall.
 */
const AXIS_CHARACTER_WIDTH = 11.4;
const AXIS_POINT_WIDTH = 4.2;
const AXIS_DIGIT_HEIGHT = 12;
/** The least room between two x numbers: closer than a decimal point is wide, "0.25 0.5" reads as one number. */
export const MIN_NUMBER_GAP = AXIS_POINT_WIDTH;
/** The least room between two y numbers. */
const MIN_ROW_GAP = 2;

/** The width of an axis number as drawn, in base px. */
export const numberTextWidth = (text: string): number => Array.from(text).reduce((width, character) => width + (/[.,]/.test(character) ? AXIS_POINT_WIDTH : AXIS_CHARACTER_WIDTH), 0);

/**
 * The numbers on every nth grid line from 0, for the smallest n whose numbers keep apart and are each clear. Past the
 * farthest value only 0 is left, which every n keeps, so 0 stays even where it isn't clear, and the search always ends.
 */
function thinnedEvenly(values: readonly number[], step: number, keepApart: (one: number, next: number) => boolean, isClear: (value: number) => boolean = () => true): readonly number[] {
	const farthest = Math.max(0, ...values.map((value) => Math.abs(Math.round(value / step))));
	for (let nth = 1; ; nth += 1) {
		const kept = values.filter((value) => Math.round(value / step) % nth === 0);
		if (nth > farthest || kept.every((value, index) => isClear(value) && (index === 0 || keepApart(kept[index - 1], value)))) return kept;
	}
}

/**
 * The x-axis numbers that have room side by side, from ascending multiples of `step`: all of them, or where two would
 * run together (a narrow plane in large text) every second one, every third, and so on, counted from 0. `isClear` says
 * whether a number clears whatever else the caller draws in its row.
 */
export function xNumbersWithRoom(values: readonly number[], step: number, unitsPerPixel: number, textOf: (value: number) => string, isClear?: (value: number) => boolean): readonly number[] {
	const halfWidth = (value: number) => numberTextWidth(textOf(value)) / 2;
	return thinnedEvenly(values, step, (one, next) => (next - one) / unitsPerPixel - halfWidth(one) - halfWidth(next) >= MIN_NUMBER_GAP, isClear);
}

/**
 * As xNumbersWithRoom for the y-axis, whose numbers stand one above the other, so only their height counts. `isClear`
 * says whether a number clears whatever else the caller draws there.
 */
export function yNumbersWithRoom(values: readonly number[], step: number, unitsPerPixel: number, isClear?: (value: number) => boolean): readonly number[] {
	return thinnedEvenly(values, step, (one, next) => (next - one) / unitsPerPixel >= AXIS_DIGIT_HEIGHT + MIN_ROW_GAP, isClear);
}
