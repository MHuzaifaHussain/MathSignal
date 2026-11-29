// FunctionCurve's float catalog: curves that are not polynomials (exponentials, logs, sigmoid, tanh, GELU), each a
// float64 function with its own slope function. Each declares the grid points where its value or slope is exact
// (eˣ at 0, sigmoid's 1/2 and 1/4 at 0, log x's slope 1/x everywhere), so exactness comes from the inputs, never
// from a float's digits. The slope functions are board internals: no string states a slope formula. Pure, so
// scripts/check-boards.mjs checks it. Design and reasoning: decision 0026.
import { compareFractions, divideFractions, formatFraction, fraction, toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { erf } from './erf.ts';

export type FloatCurveId = 'pow2' | 'pow10' | 'exp' | 'pow3' | 'log2' | 'log10' | 'log' | 'sigmoid' | 'tanh' | 'gelu';

export interface FloatFunction {
	kind: 'float';
	id: FloatCurveId;
	name: SpokenLine;
	variable: 'x';
	/** The curve exists only for x above `above` (log x: x > 0); null for every x. */
	domain: { above: number } | null;
	value(x: number): number;
	slope(x: number): number;
	/** The exact value at a grid point where it is a Fraction, else null. */
	exactValue(x: Fraction): Fraction | null;
	/** The exact slope at a grid point where it is a Fraction, else null. */
	exactSlope(x: Fraction): Fraction | null;
}

/** A declared exact value or slope must match the float one this closely (spec "Float catalog"). */
const EXACT_AGREEMENT = 1e-12;
/** The centered difference that checks each slope function, and how closely they must agree. */
const SLOPE_CHECK_STEP = 1e-5;
const SLOPE_CHECK_AGREEMENT = 1e-6;

const ZERO = fraction(0, 1);
const ONE = fraction(1, 1);
const isZero = (x: Fraction) => compareFractions(x, ZERO) === 0;
const never = (): null => null;
const SQRT_TWO_PI = Math.sqrt(2 * Math.PI);

/** base^exponent as a Fraction, for a whole exponent of either sign; throws when it leaves the safe integers. */
function wholePower(base: number, exponent: number): Fraction {
	const magnitude = base ** Math.abs(exponent);
	if (!Number.isSafeInteger(magnitude)) throw new Error(`floatCurves: ${base} to the ${exponent} overflows safe integers`);
	return exponent >= 0 ? fraction(magnitude, 1) : fraction(1, magnitude);
}

/** k when n = base^k for a whole k ≥ 0, else null. Integer division only, so no float log decides it. */
function wholeLog(n: number, base: number): number | null {
	let power = 0;
	let rest = n;
	while (rest > 1 && rest % base === 0) {
		rest /= base;
		power += 1;
	}
	return rest === 1 ? power : null;
}

/** log_base(x) when x is a whole power of base (base⁻ᵏ = 1/baseᵏ included), else null. */
function exactLog(x: Fraction, base: number): Fraction | null {
	if (x.denominator === 1) {
		const power = wholeLog(x.numerator, base);
		return power === null ? null : fraction(power, 1);
	}
	if (x.numerator !== 1) return null;
	const power = wholeLog(x.denominator, base);
	return power === null ? null : fraction(-power, 1);
}

function domainError(id: FloatCurveId, x: Fraction): Error {
	return new Error(`floatCurves: ${id} has no value at x = ${toNumber(x)}`);
}

/** bˣ: exact at whole x, never an exact slope (b^x log b is irrational there). */
function power(id: FloatCurveId, base: number, name: SpokenLine): FloatFunction {
	const logBase = Math.log(base);
	return {
		kind: 'float',
		id,
		name,
		variable: 'x',
		domain: null,
		value: (x) => base ** x,
		slope: (x) => base ** x * logBase,
		exactValue: (x) => (x.denominator === 1 ? wholePower(base, x.numerator) : null),
		exactSlope: never,
	};
}

/** log_b x on x > 0: exact where x is a whole power of b, never an exact slope (1/(x log b)); both throw off x > 0. */
function logarithm(id: FloatCurveId, base: number, value: (x: number) => number, name: SpokenLine): FloatFunction {
	const logBase = Math.log(base);
	return {
		kind: 'float',
		id,
		name,
		variable: 'x',
		domain: { above: 0 },
		value,
		slope: (x) => 1 / (x * logBase),
		exactValue: (x) => {
			if (x.numerator <= 0) throw domainError(id, x);
			return exactLog(x, base);
		},
		exactSlope: (x) => {
			if (x.numerator <= 0) throw domainError(id, x);
			return null;
		},
	};
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
/** Φ, the standard normal CDF, through erf. */
const normalCdf = (x: number) => 0.5 * (1 + erf(x * Math.SQRT1_2));
const normalDensity = (x: number) => Math.exp(-0.5 * x * x) / SQRT_TWO_PI;

/** A curve whose only exact point is x = 0. */
const exactAtZero = (atZero: Fraction) => (x: Fraction) => (isZero(x) ? atZero : null);

export const FLOAT_CATALOG: Readonly<Record<FloatCurveId, FloatFunction>> = {
	pow2: power('pow2', 2, { visible: 'y = 2ˣ', spoken: 'y equals 2 to the x' }),
	pow10: power('pow10', 10, { visible: 'y = 10ˣ', spoken: 'y equals 10 to the x' }),
	exp: {
		kind: 'float',
		id: 'exp',
		name: { visible: 'y = eˣ', spoken: 'y equals e to the x' },
		variable: 'x',
		domain: null,
		value: Math.exp,
		slope: Math.exp,
		exactValue: exactAtZero(ONE),
		exactSlope: exactAtZero(ONE),
	},
	pow3: power('pow3', 3, { visible: 'y = 3ˣ', spoken: 'y equals 3 to the x' }),
	log2: logarithm('log2', 2, Math.log2, { visible: 'y = log₂ x', spoken: 'y equals log base 2 of x' }),
	log10: logarithm('log10', 10, Math.log10, { visible: 'y = log₁₀ x', spoken: 'y equals log base 10 of x' }),
	log: {
		kind: 'float',
		id: 'log',
		name: { visible: 'y = log x', spoken: 'y equals log x' },
		variable: 'x',
		domain: { above: 0 },
		value: Math.log,
		slope: (x) => 1 / x,
		exactValue: (x) => {
			if (x.numerator <= 0) throw domainError('log', x);
			return compareFractions(x, ONE) === 0 ? ZERO : null;
		},
		exactSlope: (x) => {
			if (x.numerator <= 0) throw domainError('log', x);
			return divideFractions(ONE, x);
		},
	},
	sigmoid: {
		kind: 'float',
		id: 'sigmoid',
		name: { visible: 'sigmoid(x)', spoken: 'sigmoid of x' },
		variable: 'x',
		domain: null,
		value: sigmoid,
		slope: (x) => {
			const s = sigmoid(x);
			return s * (1 - s);
		},
		exactValue: exactAtZero(fraction(1, 2)),
		exactSlope: exactAtZero(fraction(1, 4)),
	},
	tanh: {
		kind: 'float',
		id: 'tanh',
		name: { visible: 'tanh(x)', spoken: 'tanch of x' },
		variable: 'x',
		domain: null,
		value: Math.tanh,
		slope: (x) => {
			const t = Math.tanh(x);
			return 1 - t * t;
		},
		exactValue: exactAtZero(ZERO),
		exactSlope: exactAtZero(ONE),
	},
	gelu: {
		kind: 'float',
		id: 'gelu',
		name: { visible: 'GELU(x)', spoken: 'gelu of x' },
		variable: 'x',
		domain: null,
		// The exact form x Φ(x) (PyTorch's default), not the tanh approximation.
		value: (x) => x * normalCdf(x),
		slope: (x) => normalCdf(x) + x * normalDensity(x),
		exactValue: exactAtZero(ZERO),
		exactSlope: exactAtZero(fraction(1, 2)),
	},
};

/**
 * Throws, naming the curve and the point, unless at every grid point the curve is defined, its declared exact value
 * matches `value`, `slope` matches a centered difference, and its declared exact slope matches `slope`. The setup
 * modules call it at import over every x their setups reach on the curve, as a point and as a ruler end. A domain edge
 * must be a whole number, since rulerText.domainEdge writes it as a Fraction over 1.
 */
export function validateFloatFunction(f: FloatFunction, grid: readonly Fraction[]): void {
	if (f.domain !== null && !Number.isInteger(f.domain.above)) throw new Error(`floatCurves: ${f.id}'s domain edge ${f.domain.above} is not a whole number`);
	for (const x of grid) {
		const at = toNumber(x);
		if (f.domain !== null && !(at > f.domain.above)) throw domainError(f.id, x);
		const fail = (why: string) => {
			throw new Error(`floatCurves: ${f.id} at x = ${at}: ${why}`);
		};
		const value = f.value(at);
		const slope = f.slope(at);
		const exactValue = f.exactValue(x);
		if (exactValue !== null && !(Math.abs(toNumber(exactValue) - value) <= EXACT_AGREEMENT)) {
			fail(`exactValue ${formatFraction(exactValue)} but value ${value}`);
		}
		const difference = (f.value(at + SLOPE_CHECK_STEP) - f.value(at - SLOPE_CHECK_STEP)) / (2 * SLOPE_CHECK_STEP);
		if (!(Math.abs(slope - difference) <= SLOPE_CHECK_AGREEMENT)) fail(`slope ${slope} but a centered difference gives ${difference}`);
		const exactSlope = f.exactSlope(x);
		if (exactSlope !== null && !(Math.abs(toNumber(exactSlope) - slope) <= EXACT_AGREEMENT)) {
			fail(`exactSlope ${formatFraction(exactSlope)} but slope ${slope}`);
		}
	}
}
