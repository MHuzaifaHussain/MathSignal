// The numbers under the bell. Pure, so scripts/check-boards.mjs checks them. Design and reasoning: decision 0037.
import { xNumbersWithRoom } from '../boardScale.ts';
import { formatNumber } from '../plotColors.ts';
import { VIEW_X } from './bell.ts';

/** Whole numbers but 0, and not the view's edges, where the plot's frame would cut them in half. */
const AXIS_NUMBERS: readonly number[] = Array.from({ length: VIEW_X[1] - VIEW_X[0] - 1 }, (_, index) => VIEW_X[0] + 1 + index).filter((x) => x !== 0);

export const axisNumberText = (x: number): string => formatNumber(x, 0);

/** The numbers with room under the bell: in large text on a small phone every second one. */
export const bellNumbers = (unitsPerPixel: number): readonly number[] => xNumbersWithRoom(AXIS_NUMBERS, 1, unitsPerPixel, axisNumberText);
