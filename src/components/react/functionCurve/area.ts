// The area family's model: strip sums under an exact curve and the area so far, all in Fractions, so every total
// the integrals boards print is exact. A strip is as tall as the curve at its left edge, its right edge or its middle.
// Pure, so scripts/check-boards.mjs checks it against closed forms. Design and reasoning: decision 0026 (spec "Setup
// strips-to-area").
import { addFractions, compareFractions, divideFractions, formatFraction, fraction, multiplyFractions, subtractFractions, type Fraction } from '../boardMath.ts';
import { areaBetween, evaluate, integralCoefficients, type ExactFunction, type Piece } from './functions.ts';

export type StripRule = 'left' | 'right' | 'middle';

export interface StripRow {
	from: Fraction;
	to: Fraction;
	/** Where the strip's height is read: its left edge, its right edge or its middle. */
	at: Fraction;
	height: Fraction;
}

const ZERO = fraction(0, 1);
const HALF = fraction(1, 2);

function assertStripSum(n: number, a: Fraction, b: Fraction): void {
	if (Number.isInteger(n) && n >= 1 && compareFractions(a, b) < 0) return;
	throw new Error(`area: ${n} strips from ${formatFraction(a)} to ${formatFraction(b)} is not a strip sum`);
}

function heightPoint(from: Fraction, to: Fraction, where: StripRule): Fraction {
	switch (where) {
		case 'left':
			return from;
		case 'right':
			return to;
		case 'middle':
			return multiplyFractions(addFractions(from, to), HALF);
	}
}

/** The n strips of equal width from a to b, left to right, each with the point its height is read at. */
export function stripRows(f: ExactFunction, a: Fraction, b: Fraction, n: number, where: StripRule): readonly StripRow[] {
	assertStripSum(n, a, b);
	const width = divideFractions(subtractFractions(b, a), fraction(n, 1));
	return Array.from({ length: n }, (_, index) => {
		const from = addFractions(a, multiplyFractions(fraction(index, 1), width));
		const to = addFractions(from, width);
		const at = heightPoint(from, to, where);
		return { from, to, at, height: evaluate(f, at) };
	});
}

/** The strips' total: every height times the width, added. */
export function stripTotal(f: ExactFunction, a: Fraction, b: Fraction, n: number, where: StripRule): Fraction {
	const rows = stripRows(f, a, b, n, where);
	const width = subtractFractions(rows[0].to, rows[0].from);
	return multiplyFractions(rows.reduce((sum, row) => addFractions(sum, row.height), ZERO), width);
}

/** The signed area from 0 to `to`: negative to the left of 0, where the area so far counts back. */
export function areaSoFar(f: ExactFunction, to: Fraction): Fraction {
	const order = compareFractions(to, ZERO);
	if (order === 0) return ZERO;
	return order > 0 ? areaBetween(f, ZERO, to) : subtractFractions(ZERO, areaBetween(f, to, ZERO));
}

/** Where a piece's running integral is pinned to the area so far: an end it has, else 0. */
const anchorOf = (piece: Piece): Fraction => piece.from ?? piece.to ?? ZERO;

/**
 * The area so far as a curve G, with G(x) = areaSoFar(f, x): each piece's antiderivative, shifted so it meets the area
 * so far at the piece's own end, which makes G continuous wherever f's pieces meet.
 */
export function areaSoFarCurve(f: ExactFunction): ExactFunction {
	const pieces = f.pieces.map((piece): Piece => {
		const antiderivative = integralCoefficients(piece.coefficients);
		const anchor = anchorOf(piece);
		const atAnchor = antiderivative.reduceRight((sum, coefficient) => addFractions(multiplyFractions(sum, anchor), coefficient), ZERO);
		const shift = subtractFractions(areaSoFar(f, anchor), atAnchor);
		return { from: piece.from, to: piece.to, coefficients: [addFractions(antiderivative[0], shift), ...antiderivative.slice(1)] };
	});
	return { id: 'area-so-far', name: { visible: 'area so far', spoken: 'area so far' }, variable: f.variable, pieces };
}
