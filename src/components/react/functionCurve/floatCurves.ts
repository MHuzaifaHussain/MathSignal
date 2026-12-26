// FunctionCurve's float catalog: curves that are not polynomials (exponentials, logs, sigmoid, tanh, GELU), each a
// float64 function with its own slope function. Each declares the grid points where its value or slope is exact
// (eˣ at 0, sigmoid's 1/2 and 1/4 at 0, log x's slope 1/x everywhere), so exactness comes from the inputs, never
// from a float's digits. The slope functions are board internals: no string states a slope formula. Pure, so
// scripts/check-boards.mjs checks it. Design and reasoning: decision 0026.
import { compareFractions, divideFractions, formatFraction, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { erf } from './erf.ts';

export type FloatCurveId = 'pow2' | 'pow10' | 'exp' | 'pow3' | 'log2' | 'log10' | 'log' | 'sigmoid' | 'tanh' | 'gelu';

/** The logit family's curves (decision 0034): kept apart from FLOAT_CATALOG, whose ten curves are frozen. */
export type LogitCurveId = 'logit' | 'bce-positive' | 'bce-negative';
export type AnyFloatCurveId = FloatCurveId | LogitCurveId;

export interface FloatFunction<Id extends string = FloatCurveId> {
	kind: 'float';
	id: Id;
	name: SpokenLine;
	/** Every FLOAT_CATALOG curve is in x; the logit is in p, the losses in z, an average charge in the forecast q. */
	variable: 'x' | 'p' | 'z' | 'q';
	/**
	 * The curve exists only above `above` and, when set, below `below` (log x: x > 0; the logit: 0 < p < 1); null for
	 * every value of its variable.
	 */
	domain: { above: number; below?: number } | null;
	value(x: number): number;
	slope(x: number): number;
	/** The exact value at a grid point where it is a Fraction, else null. */
	exactValue(x: Fraction): Fraction | null;
	/** The exact slope at a grid point where it is a Fraction, else null. */
	exactSlope(x: Fraction): Fraction | null;
}

/** A declared exact value or slope must match the float one this closely (spec "Float catalog"). */
const EXACT_AGREEMENT = 1e-12;
/** The centered difference that checks each slope function by default, and how closely they must agree. */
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

function domainError(id: string, x: Fraction): Error {
	return new Error(`floatCurves: ${id} has no value at x = ${toNumber(x)}`);
}

/**
 * The same refusal for the curves in p or z, written in their own variable ("logit has no value at p = 1"). Kept apart
 * from domainError so the batch-1 message stays one literal.
 */
function variableDomainError(f: Pick<FloatFunction<string>, 'id' | 'variable'>, at: number): Error {
	return new Error(`floatCurves: ${f.id} has no value at ${f.variable} = ${at}`);
}

/** Whether a value of the curve's variable lies strictly inside its domain. */
function inFloatDomain(f: Pick<FloatFunction<string>, 'domain'>, at: number): boolean {
	if (f.domain === null) return true;
	return at > f.domain.above && (f.domain.below === undefined || at < f.domain.below);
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
 * softplus(t) = log(1 + eᵗ), written so it neither overflows for large t nor loses digits for very negative t: for
 * t > 0 it is t + log(1 + e⁻ᵗ), else log(1 + eᵗ), and log1p keeps the small remainder exact.
 */
function softplus(t: number): number {
	return t > 0 ? t + Math.log1p(Math.exp(-t)) : Math.log1p(Math.exp(t));
}

const LOGIT_DOMAIN = { above: 0, below: 1 };
const HALF = fraction(1, 2);

/** The logit's refusal off 0 < p < 1, shared by value, slope, exactValue and exactSlope. */
function logitPoint(at: number): number {
	if (!inFloatDomain({ domain: LOGIT_DOMAIN }, at)) throw variableDomainError({ id: 'logit', variable: 'p' }, at);
	return at;
}

export const LOGIT_FAMILY_CURVES: Readonly<Record<LogitCurveId, FloatFunction<LogitCurveId>>> = {
	logit: {
		kind: 'float',
		id: 'logit',
		name: { visible: 'logit(p)', spoken: 'logit of p' },
		variable: 'p',
		domain: LOGIT_DOMAIN,
		value: (p) => Math.log(logitPoint(p) / (1 - p)),
		slope: (p) => 1 / (logitPoint(p) * (1 - p)),
		exactValue: (p) => {
			logitPoint(toNumber(p));
			return compareFractions(p, HALF) === 0 ? ZERO : null;
		},
		exactSlope: (p) => {
			logitPoint(toNumber(p));
			return divideFractions(ONE, multiplyFractions(p, subtractFractions(ONE, p)));
		},
	},
	// The log loss for a positive outcome, −log sigmoid(z), is softplus(−z); its slope is sigmoid(z) − 1.
	'bce-positive': {
		kind: 'float',
		id: 'bce-positive',
		name: { visible: '−log sigmoid(z)', spoken: 'minus log sigmoid of z' },
		variable: 'z',
		domain: null,
		value: (z) => softplus(-z),
		slope: (z) => sigmoid(z) - 1,
		exactValue: never,
		exactSlope: never,
	},
	// The log loss for a negative outcome, −log(1 − sigmoid(z)), is softplus(z); its slope is sigmoid(z).
	'bce-negative': {
		kind: 'float',
		id: 'bce-negative',
		name: { visible: '−log(1 − sigmoid(z))', spoken: 'minus log of 1 minus sigmoid of z' },
		variable: 'z',
		domain: null,
		value: softplus,
		slope: sigmoid,
		exactValue: never,
		exactSlope: never,
	},
};

/** Any float curve by id, from either record; throws on an id neither holds. */
export function floatCurveOf(id: AnyFloatCurveId): FloatFunction<AnyFloatCurveId> {
	if (Object.hasOwn(FLOAT_CATALOG, id)) return FLOAT_CATALOG[id as FloatCurveId];
	if (Object.hasOwn(LOGIT_FAMILY_CURVES, id)) return LOGIT_FAMILY_CURVES[id as LogitCurveId];
	throw new Error(`floatCurves: unknown float curve "${id}"`);
}

/**
 * Throws, naming the curve and the point, unless at every grid point the curve is defined, its declared exact value
 * matches `value`, `slope` matches a centered difference, and its declared exact slope matches `slope`. The setup
 * modules call it at import over every x their setups reach on the curve, as a point and as a ruler end. A domain edge
 * must be a whole number, since rulerText.domainEdge writes it as a Fraction over 1. A curve with a steep third
 * derivative (the logit near p = 0 or 1) passes a smaller `slopeCheckStep`, since the default difference is too coarse
 * there; the tolerance stays absolute.
 */
export function validateFloatFunction(f: FloatFunction<string>, grid: readonly Fraction[], slopeCheckStep = SLOPE_CHECK_STEP): void {
	for (const edge of f.domain === null ? [] : [f.domain.above, f.domain.below]) {
		if (edge !== undefined && !Number.isInteger(edge)) throw new Error(`floatCurves: ${f.id}'s domain edge ${edge} is not a whole number`);
	}
	for (const x of grid) {
		const at = toNumber(x);
		if (!inFloatDomain(f, at)) throw f.variable === 'x' ? domainError(f.id, x) : variableDomainError(f, at);
		const fail = (why: string) => {
			throw new Error(`floatCurves: ${f.id} at ${f.variable} = ${at}: ${why}`);
		};
		const value = f.value(at);
		const slope = f.slope(at);
		const exactValue = f.exactValue(x);
		if (exactValue !== null && !(Math.abs(toNumber(exactValue) - value) <= EXACT_AGREEMENT)) {
			fail(`exactValue ${formatFraction(exactValue)} but value ${value}`);
		}
		const difference = (f.value(at + slopeCheckStep) - f.value(at - slopeCheckStep)) / (2 * slopeCheckStep);
		if (!(Math.abs(slope - difference) <= SLOPE_CHECK_AGREEMENT)) fail(`slope ${slope} but a centered difference gives ${difference}`);
		const exactSlope = f.exactSlope(x);
		if (exactSlope !== null && !(Math.abs(toNumber(exactSlope) - slope) <= EXACT_AGREEMENT)) {
			fail(`exactSlope ${formatFraction(exactSlope)} but slope ${slope}`);
		}
	}
}
