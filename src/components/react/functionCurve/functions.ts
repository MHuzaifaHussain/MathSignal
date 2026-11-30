// FunctionCurve's exact catalog: every curve is a piecewise polynomial with Fraction coefficients, so every point,
// rise and slope is exact and prints as a terminating decimal. The derivative comes from the coefficients, and a
// corner is a boundary where the two pieces' derivatives differ. Pure, so scripts/check-boards.mjs checks it.
// Design and reasoning: decision 0020.
import { absoluteFraction, addFractions, compareFractions, divideFractions, formatFraction, fraction, fractionSign, maxFraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import type { FloatFunction } from './floatCurves.ts';
import { exactNumber, numberLine } from './numbers.ts';

export type CurveId = 'square' | 'cube' | 'loss' | 'relu' | 'abs';
/** Week 3's exact curves: the chain, gears and loss-chain pairs with their compositions, the area hill and bowl. */
export type Week3CurveId =
	| 'chain-inner'
	| 'chain-outer'
	| 'chain-whole'
	| 'gears-inner'
	| 'gears-outer'
	| 'gears-whole'
	| 'loss-inner'
	| 'loss-outer'
	| 'loss-whole'
	| 'beta-hill'
	| 'bowl-area';
/** The catalogs' curves, the one-input slices of slice mode's hill (hill.ts), the layer curves built per weight, and the
 * area so far built from a curve (area.ts).
 */
export type FunctionId = CurveId | Week3CurveId | 'hill-east' | 'hill-north' | 'layer-none' | 'layer-relu' | 'area-so-far';
export type Variable = 'x' | 'w' | 'y' | 'u';

/** One polynomial piece on [from, to]; null is an open end. coefficients[i] multiplies the variable to the power i. */
export interface Piece {
	from: Fraction | null;
	to: Fraction | null;
	coefficients: readonly Fraction[];
}

export interface ExactFunction {
	/** Optional (R7): hill.ts and the week-2 checks build exact curves without it; code tells curves apart by kind === 'float'. */
	kind?: 'exact';
	id: FunctionId;
	name: SpokenLine;
	variable: Variable;
	/** In order from left to right, each starting where the previous one ends. */
	pieces: readonly Piece[];
}

/** Any curve the board draws: a piecewise polynomial with exact coefficients, or a float curve (floatCurves.ts). */
export type CurveFunction = ExactFunction | FloatFunction;

export const isFloatCurve = (f: CurveFunction): f is FloatFunction => f.kind === 'float';

export type Slope = { kind: 'exact'; value: Fraction } | { kind: 'corner'; left: Fraction; right: Fraction };

const whole = (value: number) => fraction(value, 1);
const ZERO = whole(0);

/** Horner's rule, exactly. */
function evaluatePolynomial(coefficients: readonly Fraction[], at: Fraction): Fraction {
	let result = ZERO;
	for (let power = coefficients.length - 1; power >= 0; power -= 1) {
		result = addFractions(multiplyFractions(result, at), coefficients[power]);
	}
	return result;
}

/** The coefficients of a polynomial's derivative: i·cᵢ moves down to power i − 1. */
export function derivativeCoefficients(coefficients: readonly Fraction[]): readonly Fraction[] {
	return coefficients.slice(1).map((coefficient, index) => multiplyFractions(coefficient, whole(index + 1)));
}

/** The coefficients of an antiderivative, the inverse of derivativeCoefficients: cᵢ/(i + 1) moves up to power i + 1, constant 0. */
export function integralCoefficients(coefficients: readonly Fraction[]): readonly Fraction[] {
	return [ZERO, ...coefficients.map((coefficient, index) => divideFractions(coefficient, whole(index + 1)))];
}

const contains = (piece: Piece, at: Fraction) =>
	(piece.from === null || compareFractions(at, piece.from) >= 0) && (piece.to === null || compareFractions(at, piece.to) <= 0);

/** Every piece whose closed interval holds `at`: one inside a piece, two at a boundary. */
function piecesAt(f: ExactFunction, at: Fraction): readonly Piece[] {
	const found = f.pieces.filter((piece) => contains(piece, at));
	if (found.length === 0) throw new Error(`functions: ${f.id} has no piece at ${toNumber(at)}`);
	return found;
}

/** f(at), exactly. At a boundary both pieces agree (validateCatalog checks it), so the first is used. */
export function evaluate(f: ExactFunction, at: Fraction): Fraction {
	return evaluatePolynomial(piecesAt(f, at)[0].coefficients, at);
}

/** The slope at `at`: exact inside a piece or where two pieces meet smoothly, a corner where they meet at an angle. */
export function slopeAt(f: ExactFunction, at: Fraction): Slope {
	const [left, right] = piecesAt(f, at);
	const leftSlope = evaluatePolynomial(derivativeCoefficients(left.coefficients), at);
	if (!right) return { kind: 'exact', value: leftSlope };
	const rightSlope = evaluatePolynomial(derivativeCoefficients(right.coefficients), at);
	if (compareFractions(leftSlope, rightSlope) === 0) return { kind: 'exact', value: leftSlope };
	return { kind: 'corner', left: leftSlope, right: rightSlope };
}

/** A piece as a float function, for Mafs to sample. Never used for a number the reader sees. */
export function pieceCurve(coefficients: readonly Fraction[]): (at: number) => number {
	const floats = coefficients.map(toNumber);
	return (at) => floats.reduceRight((result, coefficient) => result * at + coefficient, 0);
}

const piece = (from: Fraction | null, to: Fraction | null, ...coefficients: number[]): Piece => ({ from, to, coefficients: coefficients.map(whole) });

export const CATALOG: Readonly<Record<CurveId, ExactFunction>> = {
	square: { id: 'square', name: { visible: 'y = x²', spoken: 'y equals x squared' }, variable: 'x', pieces: [piece(null, null, 0, 0, 1)] },
	cube: { id: 'cube', name: { visible: 'y = x³', spoken: 'y equals x cubed' }, variable: 'x', pieces: [piece(null, null, 0, 0, 0, 1)] },
	loss: {
		id: 'loss',
		name: { visible: 'L(w) = (w − 3)²', spoken: 'L of w equals w minus 3, squared' },
		variable: 'w',
		pieces: [piece(null, null, 9, -6, 1)],
	},
	relu: { id: 'relu', name: { visible: 'ReLU', spoken: 'relu' }, variable: 'x', pieces: [piece(null, ZERO, 0), piece(ZERO, null, 0, 1)] },
	abs: {
		id: 'abs',
		name: { visible: '|x|', spoken: 'the absolute value of x' },
		variable: 'x',
		pieces: [piece(null, ZERO, 0, -1), piece(ZERO, null, 0, 1)],
	},
};

/** Where each curve's corners are; every other boundary must be smooth. */
export const CORNERS: Readonly<Record<CurveId, readonly Fraction[]>> = { square: [], cube: [], loss: [], relu: [ZERO], abs: [ZERO] };

/**
 * Throws, naming the curve, unless its pieces run from an open left end to an open right end without gaps, meet
 * with equal values at every boundary, and have corners exactly where `corners` lists them.
 */
export function validateFunction(f: ExactFunction, corners: readonly Fraction[]): void {
	const fail = (why: string) => {
		throw new Error(`functions: ${f.id} ${why}`);
	};
	if (f.pieces.length === 0) fail('has no pieces');
	if (f.pieces[0].from !== null || f.pieces[f.pieces.length - 1].to !== null) fail('must have open ends on both sides');
	const found: Fraction[] = [];
	f.pieces.slice(1).forEach((next, index) => {
		const previous = f.pieces[index];
		if (previous.to === null || next.from === null || compareFractions(previous.to, next.from) !== 0) fail(`has a gap after piece ${index}`);
		const boundary = next.from as Fraction;
		if (compareFractions(evaluatePolynomial(previous.coefficients, boundary), evaluatePolynomial(next.coefficients, boundary)) !== 0) {
			fail(`jumps at ${toNumber(boundary)}`);
		}
		if (slopeAt(f, boundary).kind === 'corner') found.push(boundary);
	});
	const same = found.length === corners.length && found.every((at, index) => compareFractions(at, corners[index]) === 0);
	if (!same) fail(`has corners at [${found.map(toNumber).join(', ')}], expected [${corners.map(toNumber).join(', ')}]`);
}

for (const id of Object.keys(CATALOG) as CurveId[]) validateFunction(CATALOG[id], CORNERS[id]);

const ONE = whole(1);
const minFraction = (a: Fraction, b: Fraction): Fraction => (compareFractions(a, b) <= 0 ? a : b);

/** The product of two polynomials, exactly; an empty coefficient list is the zero polynomial. */
function multiplyPolynomials(a: readonly Fraction[], b: readonly Fraction[]): readonly Fraction[] {
	if (a.length === 0 || b.length === 0) return [];
	return Array.from({ length: a.length + b.length - 1 }, (_, power) =>
		a.reduce((sum, coefficient, index) => {
			const other = b[power - index];
			return other === undefined ? sum : addFractions(sum, multiplyFractions(coefficient, other));
		}, ZERO),
	);
}

const addConstant = (coefficients: readonly Fraction[], constant: Fraction): readonly Fraction[] =>
	coefficients.length === 0 ? [constant] : [addFractions(coefficients[0], constant), ...coefficients.slice(1)];

/** Drops zero coefficients of the highest powers, keeping at least the constant. */
function withoutTrailingZeros(coefficients: readonly Fraction[]): readonly Fraction[] {
	let length = coefficients.length;
	while (length > 1 && coefficients[length - 1].numerator === 0) length -= 1;
	return coefficients.slice(0, length);
}

/**
 * outer(inner(x)) as one polynomial, by Horner's rule over polynomials: the chain boards draw the whole curve from it,
 * so it is never typed in by hand. Only single-piece curves compose; a piecewise one throws.
 */
export function compose(outer: ExactFunction, inner: ExactFunction, id: FunctionId, name: SpokenLine, variable: Variable): ExactFunction {
	if (outer.pieces.length !== 1 || inner.pieces.length !== 1) throw new Error(`functions.compose: ${id} needs single-piece curves`);
	const innerCoefficients = inner.pieces[0].coefficients;
	const coefficients = outer.pieces[0].coefficients.reduceRight<readonly Fraction[]>(
		(result, coefficient) => addConstant(multiplyPolynomials(result, innerCoefficients), coefficient),
		[ZERO],
	);
	return { id, name, variable, pieces: [{ from: null, to: null, coefficients: withoutTrailingZeros(coefficients) }] };
}

/** The exact area under f from a to b (negative where f is below the axis), piece by piece through each antiderivative. */
export function areaBetween(f: ExactFunction, a: Fraction, b: Fraction): Fraction {
	if (compareFractions(a, b) >= 0) throw new Error(`functions.areaBetween: ${f.id} needs a < b, got ${formatFraction(a)} and ${formatFraction(b)}`);
	return f.pieces.reduce((area, { from, to, coefficients }) => {
		const low = from === null ? a : maxFraction(a, from);
		const high = to === null ? b : minFraction(b, to);
		if (compareFractions(low, high) >= 0) return area;
		const antiderivative = integralCoefficients(coefficients);
		return addFractions(area, subtractFractions(evaluatePolynomial(antiderivative, high), evaluatePolynomial(antiderivative, low)));
	}, ZERO);
}

const single = (id: Week3CurveId, variable: Variable, name: SpokenLine, ...coefficients: number[]): ExactFunction => ({
	id,
	name,
	variable,
	pieces: [piece(null, null, ...coefficients)],
});

const CHAIN_INNER = single('chain-inner', 'x', { visible: 'u = x² + 1', spoken: 'u equals x squared plus 1' }, 1, 0, 1);
const CHAIN_OUTER = single('chain-outer', 'u', { visible: 'y = u²', spoken: 'y equals u squared' }, 0, 0, 1);
const GEARS_INNER = single('gears-inner', 'x', { visible: 'u = 3x', spoken: 'u equals 3 x' }, 0, 3);
const GEARS_OUTER = single('gears-outer', 'u', { visible: 'y = 2u', spoken: 'y equals 2 u' }, 0, 2);
const LOSS_INNER = single('loss-inner', 'w', { visible: 'u = 2w', spoken: 'u equals 2 w' }, 0, 2);
const LOSS_OUTER = single('loss-outer', 'u', { visible: 'L = (u − 3)²', spoken: 'L equals u minus 3, squared' }, 9, -6, 1);

export const WEEK3_CATALOG: Readonly<Record<Week3CurveId, ExactFunction>> = {
	'chain-inner': CHAIN_INNER,
	'chain-outer': CHAIN_OUTER,
	'chain-whole': compose(CHAIN_OUTER, CHAIN_INNER, 'chain-whole', { visible: 'y = (x² + 1)²', spoken: 'y equals x squared plus 1, all squared' }, 'x'),
	'gears-inner': GEARS_INNER,
	'gears-outer': GEARS_OUTER,
	'gears-whole': compose(GEARS_OUTER, GEARS_INNER, 'gears-whole', { visible: 'y = 6x', spoken: 'y equals 6 x' }, 'x'),
	'loss-inner': LOSS_INNER,
	'loss-outer': LOSS_OUTER,
	'loss-whole': compose(LOSS_OUTER, LOSS_INNER, 'loss-whole', { visible: 'L = (2w − 3)²', spoken: 'L equals 2 w minus 3, squared' }, 'w'),
	// (3/2)x² − (3/4)x³ on [0, 2] and 0 outside: smooth at 0, a corner at 2 (slopes −3 and 0), total area 1.
	'beta-hill': {
		id: 'beta-hill',
		name: { visible: 'y = ¾x²(2 − x)', spoken: 'y equals three quarters x squared times the quantity 2 minus x' },
		variable: 'x',
		pieces: [piece(null, ZERO, 0), { from: ZERO, to: whole(2), coefficients: [ZERO, ZERO, fraction(3, 2), fraction(-3, 4)] }, piece(whole(2), null, 0)],
	},
	'bowl-area': single('bowl-area', 'x', { visible: 'y = x²', spoken: 'y equals x squared' }, 0, 0, 1),
};

const WEEK3_CORNERS: Readonly<Record<Week3CurveId, readonly Fraction[]>> = {
	'chain-inner': [],
	'chain-outer': [],
	'chain-whole': [],
	'gears-inner': [],
	'gears-outer': [],
	'gears-whole': [],
	'loss-inner': [],
	'loss-outer': [],
	'loss-whole': [],
	'beta-hill': [whole(2)],
	'bowl-area': [],
};

for (const id of Object.keys(WEEK3_CATALOG) as Week3CurveId[]) validateFunction(WEEK3_CATALOG[id], WEEK3_CORNERS[id]);

export type Activation = 'none' | 'relu';

/** coefficient·unit with the coefficient's size only (its sign goes to signedSum): "x", "1.5x", "2 ReLU(x − 1)". */
function scaledTerm(coefficient: Fraction, unit: SpokenLine, visibleGap: string): SpokenLine {
	const size = absoluteFraction(coefficient);
	if (compareFractions(size, ONE) === 0) return unit;
	const number = numberLine(exactNumber(size));
	return { visible: `${number.visible}${visibleGap}${unit.visible}`, spoken: `${number.spoken} ${unit.spoken}` };
}

const sizeOf = (value: Fraction): SpokenLine => numberLine(exactNumber(absoluteFraction(value)));

interface SignedTerm {
	sign: -1 | 0 | 1;
	text: SpokenLine;
}

/** Terms joined by their signs, zero terms left out: a leading "−" only when the first is negative, then " + " or " − ". */
function signedSum(terms: readonly SignedTerm[]): SpokenLine {
	const kept = terms.filter((term) => term.sign !== 0);
	if (kept.length === 0) return { visible: '0', spoken: '0' };
	const [first, ...rest] = kept;
	const start = first.sign < 0 ? { visible: `−${first.text.visible}`, spoken: `minus ${first.text.spoken}` } : first.text;
	return rest.reduce(
		(sum, term) => ({
			visible: `${sum.visible} ${term.sign < 0 ? '−' : '+'} ${term.text.visible}`,
			spoken: `${sum.spoken} ${term.sign < 0 ? 'minus' : 'plus'} ${term.text.spoken}`,
		}),
		start,
	);
}

const equation = (body: SpokenLine): SpokenLine => ({ visible: `y = ${body.visible}`, spoken: `y equals ${body.spoken}` });

const X: SpokenLine = { visible: 'x', spoken: 'x' };
const RELU_X: SpokenLine = { visible: 'ReLU(x)', spoken: 'relu of x' };
const RELU_X_MINUS_1: SpokenLine = { visible: 'ReLU(x − 1)', spoken: 'relu of x minus 1' };

/**
 * ReLU(x) + v ReLU(x − 1) with v's sign: "ReLU(x) − 2 ReLU(x − 1)". The spoken form pauses after "relu of x" ("relu of
 * x, minus 2 relu of x minus 1"), so it can't be heard as relu of x minus 2, as the catalog's "u minus 3, squared" does.
 */
function reluSum(v: Fraction): SpokenLine {
	const sign = fractionSign(v);
	if (sign === 0) return RELU_X;
	const term = scaledTerm(v, RELU_X_MINUS_1, ' ');
	return { visible: `${RELU_X.visible} ${sign < 0 ? '−' : '+'} ${term.visible}`, spoken: `${RELU_X.spoken}, ${sign < 0 ? 'minus' : 'plus'} ${term.spoken}` };
}

/**
 * The two-unit network's output for weight v, as an exact curve: with no activation x + v(x − 1), one line through
 * (1, 1) for every v; with ReLU, ReLU(x) + v ReLU(x − 1), with corners at 0 and 1 (only at 0 when v = 0). Named as the
 * layers readouts write it ("y = 2x − 1", "y = ReLU(x) − 2 ReLU(x − 1)"), and validated before it is returned.
 */
export function layerCurve(activation: Activation, v: Fraction): ExactFunction {
	const slope = addFractions(ONE, v);
	const intercept = subtractFractions(ZERO, v);
	if (activation === 'none') {
		const line: ExactFunction = {
			id: 'layer-none',
			name: equation(signedSum([{ sign: fractionSign(slope), text: scaledTerm(slope, X, '') }, { sign: fractionSign(intercept), text: sizeOf(intercept) }])),
			variable: 'x',
			pieces: [{ from: null, to: null, coefficients: [intercept, slope] }],
		};
		validateFunction(line, []);
		return line;
	}
	const relu: ExactFunction = {
		id: 'layer-relu',
		name: equation(reluSum(v)),
		variable: 'x',
		pieces: [piece(null, ZERO, 0), { from: ZERO, to: ONE, coefficients: [ZERO, ONE] }, { from: ONE, to: null, coefficients: [intercept, slope] }],
	};
	validateFunction(relu, fractionSign(v) === 0 ? [ZERO] : [ZERO, ONE]);
	return relu;
}
