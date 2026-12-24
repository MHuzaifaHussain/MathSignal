// The discrete side of cdf-stairs (decision 0035): a count's bars and its running total F, which climbs only at a value
// the count can take. Everything is an exact Fraction, so the copy can name each step's two levels. Pure, so
// scripts/check-boards.mjs checks it.
import { addFractions, compareFractions, fraction, toNumber, type Fraction } from '../boardMath.ts';
import { binomial, P_STEPS } from '../distributionBoard/families.ts';
import { halfSteps } from './curveAxis.ts';

export interface StairsBar {
	value: number;
	chance: Fraction;
	/** F(value): this bar and every one before it. */
	total: Fraction;
}

export interface StairsModel {
	/** One bar per value, in order, each value one more than the last. */
	bars: readonly StairsBar[];
}

/** One step of the stairs: the bar's own chance, and the running total just below and at its value. */
export interface StairsStep {
	jump: Fraction;
	before: Fraction;
	after: Fraction;
}

const NOTHING_YET = fraction(0, 1);
/** A fair coin on families.ts' chance grid: 10/20. */
const FAIR = P_STEPS / 2;

/** The number of heads in n fair coins. */
export function coinsModel(n: 4 | 10): StairsModel {
	let total = NOTHING_YET;
	const bars = binomial(n, FAIR).bars.map(({ value, probability }) => {
		total = addFractions(total, probability);
		return { value, chance: probability, total };
	});
	return { bars };
}

/** Where a reading can stand: every half step, from half a value before the first bar to half a value past the last. */
export const readingStops = (model: StairsModel): Fraction[] => halfSteps(model.bars[0].value, model.bars[model.bars.length - 1].value);

/** The bar standing at x, or null between values and past the ends. */
export const barAt = (model: StairsModel, x: Fraction): StairsBar | null => model.bars.find((bar) => compareFractions(fraction(bar.value, 1), x) === 0) ?? null;

/** The last bar at or before x, whose level the running total holds there; null before the first value. */
export const lastBarBy = (model: StairsModel, x: Fraction): StairsBar | null => model.bars.findLast((bar) => compareFractions(fraction(bar.value, 1), x) <= 0) ?? null;

/** F(x): the chance of at most x. */
export const runningTotalAt = (model: StairsModel, x: Fraction): Fraction => lastBarBy(model, x)?.total ?? NOTHING_YET;

export function stepAt(model: StairsModel, value: number): StairsStep {
	const index = model.bars.findIndex((bar) => bar.value === value);
	if (index < 0) throw new Error(`stairsModel.stepAt: no bar stands at ${value}, so the running total has no step there`);
	const { chance, total } = model.bars[index];
	return { jump: chance, before: index === 0 ? NOTHING_YET : model.bars[index - 1].total, after: total };
}

/** The first value where the running total is at least u, or `'lump'` when every bar drawn stays below it. */
export function firstReach(model: StairsModel, u: Fraction): number | 'lump' {
	if (u.numerator <= 0 || compareFractions(u, fraction(1, 1)) >= 0) throw new Error(`stairsModel.firstReach: u must be between 0 and 1, got ${toNumber(u)}`);
	return model.bars.find((bar) => compareFractions(bar.total, u) >= 0)?.value ?? 'lump';
}
