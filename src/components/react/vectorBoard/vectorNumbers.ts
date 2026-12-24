// VectorBoard2D's numbers and their spoken form (decision 0029). FunctionCurve's numbers.ts does the rounding; this file
// only says which of the board's values are exact and how each is written, so no other module here formats a rounded
// number. "≈" marks every rounded number and nothing else. Exactness comes from whole numbers and Fractions, never from
// a float's digits.
import { fraction, isPerfectSquare, type Fraction } from '../boardMath.ts';
import { exactNumber, floatNumber, listLine, numberLine } from '../functionCurve/numbers.ts';
import type { Vec2 } from './model.ts';

/** "≈ 3.6056". Throws, as numbers.ts does, near a rounding boundary or for a value that rounds to 0. */
export const floatText = (x: number): string => numberLine(floatNumber(x)).visible;

/** "about 2.8284", for a rounded number inside a sentence in words. */
export const aboutText = (x: number): string => listLine([floatNumber(x)]).visible;

/** An exact value: "4.8", "−3", or "9/41 ≈ 0.2195" when it has no short decimal. */
export const exactText = (value: Fraction): string => numberLine(exactNumber(value)).visible;

/** √n when it is whole, else null. Throws unless n is a whole number from 0 up, as a squared grid length is. */
function wholeRoot(n: number): number | null {
	if (!Number.isInteger(n) || n < 0) throw new Error(`VectorBoard2D: a square root needs a whole number at least 0, got ${n}.`);
	return isPerfectSquare(n) ? Math.sqrt(n) : null;
}

/** "5" for 25, "√13" for 13: the exact root. Roots aren't simplified, so they match the arithmetic beside them. */
export function rootSymbol(n: number): string {
	const root = wholeRoot(n);
	return root === null ? `√${n}` : String(root);
}

/** The root's value: "5" for 25, "√13 ≈ 3.6056" for 13, "0" for 0. */
export function rootValueText(n: number): string {
	return wholeRoot(n) === null ? `${rootSymbol(n)} ${floatText(Math.sqrt(n))}` : rootSymbol(n);
}

/** The end of an equation after "√n": "= 5" for 25, "≈ 3.6056" for 13. */
export function rootEquation(n: number): string {
	const root = wholeRoot(n);
	return root === null ? floatText(Math.sqrt(n)) : `= ${root}`;
}

/** The length of a vector of whole or half steps: exact when it can be, "2.5" for (1.5, 2), else "≈ 1.1180" for (1, 0.5). */
export function halfStepLengthText(v: Vec2): string {
	// Twice the vector is whole, so its squared length says exactly whether the length has a decimal.
	const doubledSquared = 4 * (v[0] * v[0] + v[1] * v[1]);
	const doubled = wholeRoot(doubledSquared);
	return doubled === null ? floatText(Math.sqrt(doubledSquared) / 2) : exactText(fraction(doubled, 2));
}

/** Angles keep 1 place, the one exception to 4: nobody reads degrees any finer. */
export const ANGLE_PLACES = 1;
/** An angle this close to a rounding boundary, in degrees, could round differently elsewhere. */
const ANGLE_ROUNDING_GUARD = 1e-9;
const ANGLE_SCALE = 10 ** ANGLE_PLACES;
const LARGEST_ANGLE = 180;

/** "94.4": an angle between two vectors, in degrees. */
export function angleText(degrees: number): string {
	if (!(degrees >= 0 && degrees <= LARGEST_ANGLE)) throw new Error(`VectorBoard2D: an angle is from 0° to ${LARGEST_ANGLE}°, got ${degrees}.`);
	const scaled = degrees * ANGLE_SCALE;
	if (Math.abs(scaled - Math.floor(scaled) - 0.5) / ANGLE_SCALE < ANGLE_ROUNDING_GUARD) {
		throw new Error(`VectorBoard2D: ${degrees}° sits within ${ANGLE_ROUNDING_GUARD}° of a ${ANGLE_PLACES}-place rounding boundary.`);
	}
	return degrees.toFixed(ANGLE_PLACES);
}

/** Each symbol but "≈" in words. The longer forms come first, so "(−1)²" isn't read as "minus 1 squared". */
const SYMBOL_WORDS: readonly (readonly [RegExp, string])[] = [
	[/\(−(\d+(?:\.\d+)?)\)²/g, 'the square of minus $1'],
	[/(\d)²/g, '$1 squared'],
	[/√\(([^()]+)\)/g, 'the square root of $1'],
	[/√(\d+)/g, 'the square root of $1'],
	[/ ≤ /g, ', at most '],
	[/ = /g, ' equals '],
	[/ \+ /g, ' plus '],
	[/ × /g, ' times '],
	[/ − /g, ' minus '],
	[/−/g, 'minus '],
	[/L∞/g, 'L infinity'],
];

/** The board's symbols in words: screen readers skip or misname "=", "√", "²", "≤", "+", "×", "−" and "∞". */
export function spokenSymbols(text: string): string {
	return SYMBOL_WORDS.reduce((line, [symbol, words]) => line.replace(symbol, words), text);
}

/** "≈" said "about": a screen reader reads the sign as "almost equal to". */
export function spokenNumbers(text: string): string {
	return text.replaceAll(' ≈ ', ', about ').replace(/^≈ /, 'about ');
}
