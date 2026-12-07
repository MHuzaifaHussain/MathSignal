// Two dice and the ways to pair them (decision 0027): which of the 36 pairs can happen, the totals they add to, and the
// exact mean, variance and covariance. Pure, so scripts/check-boards.mjs checks every pairing.
import { addFractions, fraction, multiplyFractions, subtractFractions, type Fraction } from '../boardMath.ts';
import { distributionFromPmf, mean, variance, type Distribution } from './model.ts';
import { twoDiceOutcomes } from './sources.ts';

export const PAIRING_IDS = ['two-dice', 'copy', 'mirror'] as const;
export type PairingId = (typeof PAIRING_IDS)[number];

export interface DicePair {
	id: string;
	/** "2,5", and its words, as EventSpace writes them. */
	label: string;
	spoken: string;
	first: number;
	second: number;
	total: number;
	/** 1 when the pairing can give this pair, else 0: every pair that can happen is equally likely. */
	weight: 0 | 1;
}

/** The faces of two opposite sides of a die add to 7. */
const OPPOSITE_FACES = 7;

const CAN_HAPPEN: Readonly<Record<PairingId, (first: number, second: number) => boolean>> = {
	'two-dice': () => true,
	copy: (first, second) => second === first,
	mirror: (first, second) => second === OPPOSITE_FACES - first,
};

/** All 36 pairs in grid order (first die down, second die across), weighted by one pairing. */
function weighted(pairing: PairingId): readonly DicePair[] {
	return twoDiceOutcomes().map(({ id, label, spoken, row, col }) => {
		const [first, second] = [row + 1, col + 1];
		return { id, label, spoken, first, second, total: first + second, weight: CAN_HAPPEN[pairing](first, second) ? 1 : 0 };
	});
}

export const PAIRINGS: Readonly<Record<PairingId, readonly DicePair[]>> = {
	'two-dice': weighted('two-dice'),
	copy: weighted('copy'),
	mirror: weighted('mirror'),
};

/** The distribution of some number read off each pair. */
const distributionBy = (pairing: PairingId, valueOf: (pair: DicePair) => number): Distribution =>
	distributionFromPmf(PAIRINGS[pairing].map((pair) => ({ value: valueOf(pair), weight: pair.weight })));

/** The distribution of X + Y: one bar per total that can happen, and the number of pairs that can as its weight. */
export const totals = (pairing: PairingId): Distribution => distributionBy(pairing, (pair) => pair.total);

/** The pairs that add to `total` and can happen, in first-die order. */
export function pairsOf(pairing: PairingId, total: number): readonly DicePair[] {
	return PAIRINGS[pairing].filter((pair) => pair.weight > 0 && pair.total === total);
}

export interface PairMoments {
	meanX: Fraction;
	meanY: Fraction;
	meanTotal: Fraction;
	varianceX: Fraction;
	varianceY: Fraction;
	covariance: Fraction;
	varianceTotal: Fraction;
}

const isSame = (a: Fraction, b: Fraction) => a.numerator === b.numerator && a.denominator === b.denominator;

/** Every moment the board states, each worked out from the pairs; throws unless Var[X + Y] = Var[X] + Var[Y] + 2Cov[X, Y]. */
export function pairMoments(pairing: PairingId): PairMoments {
	const x = distributionBy(pairing, (pair) => pair.first);
	const y = distributionBy(pairing, (pair) => pair.second);
	const total = totals(pairing);
	const meanOfProduct = mean(distributionBy(pairing, (pair) => pair.first * pair.second));
	const moments: PairMoments = {
		meanX: mean(x),
		meanY: mean(y),
		meanTotal: mean(total),
		varianceX: variance(x),
		varianceY: variance(y),
		covariance: subtractFractions(meanOfProduct, multiplyFractions(mean(x), mean(y))),
		varianceTotal: variance(total),
	};
	const summed = addFractions(addFractions(moments.varianceX, moments.varianceY), multiplyFractions(fraction(2, 1), moments.covariance));
	if (!isSame(summed, moments.varianceTotal)) throw new Error(`pairings: "${pairing}" breaks Var[X + Y] = Var[X] + Var[Y] + 2Cov[X, Y]`);
	return moments;
}

/** The totals with the most pairs, in order. */
export function tallestTotals(pairing: PairingId): readonly number[] {
	const { bars } = totals(pairing);
	const most = Math.max(...bars.map((bar) => bar.weight));
	return bars.filter((bar) => bar.weight === most).map((bar) => bar.value);
}
