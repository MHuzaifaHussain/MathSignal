// The chain family's setup (chain-of-rulers): three presets of an inner link u = g(x), an outer link y = f(u) and the
// whole chain f(g(x)), each link with its own view, the ruler ladder, the guess grid and the opening. One ruler of
// length h in x is three rulers, one per link (chainRulers). Every grid value is a Fraction, and validateChainSetup
// proves at import that every point stays on its view and every printed value is an exact decimal within 9 places.
// Design and reasoning: decision 0026 (spec "Setup chain-of-rulers").
import { absoluteFraction, compareFractions, fraction, multiplyFractions, subtractFractions, type Fraction } from '../boardMath.ts';
import { terminatesWithin } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { WEEK3_CATALOG, evaluate, slopeAt, type ExactFunction } from './functions.ts';
import { numberText, offBoard, ruler, type Ruler } from './model.ts';
import { EXACT_DECIMAL_PLACES } from './numbers.ts';
import type { PlaneView } from './planeModel.ts';
import { H_LADDER, pointValue } from './setups.ts';

const f = fraction;

export type ChainPresetId = 'chain' | 'gears' | 'loss-chain';
export type ChainLink = 'inner' | 'outer' | 'whole';

export interface ChainPreset {
	id: ChainPresetId;
	label: SpokenLine;
	inner: ExactFunction;
	outer: ExactFunction;
	whole: ExactFunction;
	/** The point's opening x as a half-step index (xIndex = 2x), and its range after Check. */
	xIndex: number;
	xIndexRange: readonly [number, number];
	views: Readonly<Record<ChainLink, PlaneView>>;
}

export const CHAIN_LINKS: readonly ChainLink[] = ['inner', 'outer', 'whole'];

/**
 * The ruler lengths: H_LADDER without ±0.001 (spec "Why the chain ladder stops at ±0.01"), so every value on every
 * preset terminates within 9 places and the table's widest row fits the tray at 320px.
 */
export const CHAIN_LADDER: readonly Fraction[] = H_LADDER.filter((h) => compareFractions(absoluteFraction(h), f(1, 1000)) !== 0);
/** Before Check, rulers of length 0.25 or more only: ±1, ±0.5 and ±0.25. */
export const CHAIN_PRE_CHECK: readonly number[] = CHAIN_LADDER.flatMap((h, index) => (compareFractions(absoluteFraction(h), f(1, 4)) >= 0 ? [index] : []));
export const ALL_CHAIN_H: readonly number[] = CHAIN_LADDER.map((_, index) => index);

/** "Your slope for the whole chain at x = 1": 0 to 12 in halves, opening at 0; the answer is 8. */
export interface ChainGuess {
	readonly step: Fraction;
	readonly maxIndex: number;
	readonly openingIndex: number;
	readonly answerIndex: number;
}
export const CHAIN_GUESS: ChainGuess = { step: f(1, 2), maxIndex: 24, openingIndex: 0, answerIndex: 16 };
export const chainGuessValue = (index: number): Fraction => multiplyFractions(f(index, 1), CHAIN_GUESS.step);

const hIndexOf = (h: Fraction): number => CHAIN_LADDER.findIndex((entry) => compareFractions(entry, h) === 0);

/** Where the board opens and Reset returns (critic must-change 4): Chain, x = 1, h = 1, on the Whole chain view. */
export const CHAIN_OPENING: { readonly preset: ChainPresetId; readonly hIndex: number; readonly link: ChainLink } = { preset: 'chain', hIndex: hIndexOf(f(1, 1)), link: 'whole' };

// ---- Views ----
// The spec's views, with each bottom (and the Gears top) moved out only as far as the axis numbers need to fit a 270px
// plane with the 4px margin (ruling 15's rule, applied here by ruling 18): Chain Inner from 0 to −0.75, Chain Outer and
// Whole from −1 to −1.5, Gears from ±9.5 to ±10.25, Loss chain Outer and Whole from −1 to −3. Axis names are drawn
// where a letter differs from x and y: u up the inner link and across the outer one, and w and loss on Loss chain.

const LINEAR = { kind: 'linear' } as const;
/** View edges are written in quarters. */
const quarter = (value: number): Fraction => {
	const scaled = value * 4;
	if (!Number.isInteger(scaled)) throw new Error(`chainSetups: the view edge ${value} is not a multiple of 1/4`);
	return f(scaled, 4);
};

function planeView(x: readonly [number, number], y: readonly [number, number], xLines: number, yLines: number, axisNames: { x: string; y: string } | null): PlaneView {
	return { view: { x: [quarter(x[0]), quarter(x[1])], y: [quarter(y[0]), quarter(y[1])] }, equalScale: false, xLines, yLines, axisNames, yScale: LINEAR };
}

const CHAIN_VIEWS: Readonly<Record<ChainPresetId, Readonly<Record<ChainLink, PlaneView>>>> = {
	chain: {
		inner: planeView([-2, 2], [-0.75, 5.5], 1, 1, { x: 'x', y: 'u' }),
		outer: planeView([0, 6.5], [-1.5, 12], 1, 2, { x: 'u', y: 'y' }),
		whole: planeView([-1.75, 1.75], [-1.5, 12], 1, 2, null),
	},
	gears: {
		inner: planeView([-1.75, 1.75], [-10.25, 10.25], 1, 3, { x: 'x', y: 'u' }),
		outer: planeView([-5.5, 5.5], [-10.25, 10.25], 2, 3, { x: 'u', y: 'y' }),
		whole: planeView([-1.75, 1.75], [-10.25, 10.25], 1, 3, null),
	},
	'loss-chain': {
		inner: planeView([-0.5, 3.5], [-1, 7], 1, 1, { x: 'w', y: 'u' }),
		outer: planeView([-1, 7], [-3, 26], 1, 5, { x: 'u', y: 'loss' }),
		whole: planeView([-0.5, 3.5], [-3, 26], 1, 5, { x: 'w', y: 'loss' }),
	},
};

export const CHAIN_PRESETS: Readonly<Record<ChainPresetId, ChainPreset>> = {
	chain: {
		id: 'chain',
		label: { visible: 'Chain: (x² + 1)² at 1', spoken: 'Chain: x squared plus 1, all squared, at 1' },
		inner: WEEK3_CATALOG['chain-inner'],
		outer: WEEK3_CATALOG['chain-outer'],
		whole: WEEK3_CATALOG['chain-whole'],
		xIndex: 2,
		xIndexRange: [-3, 3],
		views: CHAIN_VIEWS.chain,
	},
	gears: {
		id: 'gears',
		label: { visible: 'Gears: 2 · 3x at 0', spoken: 'Gears: 2 times 3 x at 0' },
		inner: WEEK3_CATALOG['gears-inner'],
		outer: WEEK3_CATALOG['gears-outer'],
		whole: WEEK3_CATALOG['gears-whole'],
		xIndex: 0,
		xIndexRange: [-3, 3],
		views: CHAIN_VIEWS.gears,
	},
	'loss-chain': {
		id: 'loss-chain',
		label: { visible: 'Loss chain: (2w − 3)² at 0', spoken: 'Loss chain: 2 w minus 3, squared, at 0' },
		inner: WEEK3_CATALOG['loss-inner'],
		outer: WEEK3_CATALOG['loss-outer'],
		whole: WEEK3_CATALOG['loss-whole'],
		xIndex: 0,
		xIndexRange: [0, 6],
		views: CHAIN_VIEWS['loss-chain'],
	},
};

// ---- The model: one ruler through both links ----

export interface ChainRulers {
	inner: Ruler;
	/** From (u, f(u)) to (u + Δu, f(u + Δu)), with Δu the inner rise; null when Δu = 0, where it has no length. */
	outer: Ruler | null;
	whole: Ruler;
}

/**
 * The inner, outer and whole rulers of length h from x. The whole slope is the inner slope times the outer slope
 * exactly whenever Δu ≠ 0, because Δu cancels; anything else is a broken preset, so it throws.
 */
export function chainRulers(preset: ChainPreset, x: Fraction, h: Fraction): ChainRulers {
	const inner = ruler(preset.inner, x, h);
	const whole = ruler(preset.whole, x, h);
	if (inner.rise.numerator === 0) return { inner, outer: null, whole };
	const outer = ruler(preset.outer, inner.start.y, inner.rise);
	if (compareFractions(whole.slope, multiplyFractions(inner.slope, outer.slope)) !== 0) {
		throw new Error(`chainRulers: ${preset.id} at x = ${numberText(x)}, h = ${numberText(h)}: whole slope is not inner × outer`);
	}
	return { inner, outer, whole };
}

/** A tangent's slope on a single-piece link: always exact (the chain links are polynomials). */
export function linkSlope(link: ExactFunction, at: Fraction): Fraction {
	const slope = slopeAt(link, at);
	if (slope.kind !== 'exact') throw new Error(`chainSetups: ${link.id} has a corner at ${numberText(at)}`);
	return slope.value;
}

/** The point each link draws at x: (x, g(x)) on the inner link, (u, f(u)) on the outer one, (x, f(g(x))) on the whole. */
export function linkPoint(preset: ChainPreset, link: ChainLink, x: Fraction): { x: Fraction; y: Fraction } {
	const u = evaluate(preset.inner, x);
	if (link === 'inner') return { x, y: u };
	if (link === 'outer') return { x: u, y: evaluate(preset.outer, u) };
	return { x, y: evaluate(preset.whole, x) };
}

// ---- Validation, at import ----

function assertPrints(preset: ChainPreset, what: string, value: Fraction): void {
	if (!terminatesWithin(value, EXACT_DECIMAL_PLACES)) throw new Error(`validateChainSetup: ${preset.id}'s ${what} has no exact decimal within ${EXACT_DECIMAL_PLACES} places`);
}

/** Every value a state at (x, h) prints: the point on each link, each ruler's end, rise and slope, the tangents and the miss. */
function printedValues(preset: ChainPreset, x: Fraction, h: Fraction): readonly [string, Fraction][] {
	const r = chainRulers(preset, x, h);
	const u = r.inner.start.y;
	const tangents: [string, Fraction][] = [
		['inner tangent', linkSlope(preset.inner, x)],
		['outer tangent', linkSlope(preset.outer, u)],
		['whole tangent', linkSlope(preset.whole, x)],
	];
	const rulers = [r.inner, r.outer, r.whole].flatMap((entry, index): [string, Fraction][] => {
		if (entry === null) return [];
		const name = ['inner', 'outer', 'whole'][index];
		return [[`${name} start`, entry.start.y], [`${name} end x`, entry.end.x], [`${name} end`, entry.end.y], [`${name} rise`, entry.rise], [`${name} run`, entry.run], [`${name} slope`, entry.slope]];
	});
	const miss: [string, Fraction] = ['whole miss', subtractFractions(r.whole.slope, linkSlope(preset.whole, x))];
	return [['x', x], ['h', h], ['u', u], ...rulers, ...tangents, miss];
}

/**
 * Throws, naming the preset, unless every link view holds its point over the whole x range and every value any state
 * prints (before Check and after, every x and h) terminates within 9 places; and unless the guess grid holds the
 * answer, the opening isn't the answer, and the answer is the whole chain's slope at the opening point.
 */
export function validateChainSetup(presets: Partial<Readonly<Record<ChainPresetId, ChainPreset>>> = CHAIN_PRESETS): void {
	for (const preset of Object.values(presets)) {
		const [low, high] = preset.xIndexRange;
		if (preset.xIndex < low || preset.xIndex > high) throw new Error(`validateChainSetup: ${preset.id} opens outside its x range`);
		for (let xIndex = low; xIndex <= high; xIndex += 1) {
			const x = pointValue(xIndex);
			for (const link of CHAIN_LINKS) {
				if (offBoard(preset.views[link].view, linkPoint(preset, link, x))) throw new Error(`validateChainSetup: ${preset.id} loses its point on the ${link} link at x = ${numberText(x)}`);
			}
			for (const h of CHAIN_LADDER) for (const [what, value] of printedValues(preset, x, h)) assertPrints(preset, what, value);
		}
	}
	const { maxIndex, openingIndex, answerIndex } = CHAIN_GUESS;
	if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex > maxIndex) throw new Error('validateChainSetup: the answer is not on the guess grid');
	if (openingIndex === answerIndex) throw new Error('validateChainSetup: the guess opens on the answer');
	for (let index = 0; index <= maxIndex; index += 1) {
		if (!terminatesWithin(chainGuessValue(index), EXACT_DECIMAL_PLACES)) throw new Error(`validateChainSetup: the guess value ${index} has no exact decimal`);
	}
	const opening = CHAIN_PRESETS[CHAIN_OPENING.preset];
	const answer = linkSlope(opening.whole, pointValue(opening.xIndex));
	if (compareFractions(answer, chainGuessValue(answerIndex)) !== 0) throw new Error(`validateChainSetup: the answer ${numberText(chainGuessValue(answerIndex))} is not the whole chain's slope ${numberText(answer)}`);
	if (CHAIN_OPENING.hIndex < 0 || !CHAIN_PRE_CHECK.includes(CHAIN_OPENING.hIndex)) throw new Error('validateChainSetup: the board opens on a ruler it does not offer before Check');
}

validateChainSetup();

