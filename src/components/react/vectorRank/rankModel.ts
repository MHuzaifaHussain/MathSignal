// VectorRank's math: one query arrow scored against several stored ones by dot product, cosine similarity and distance.
// Arrows are pairs of Fractions, whole numbers or fifths once the average is subtracted, and every comparison is exact,
// so a tie is a true tie and no winner hangs on a float's last digit. Floats appear only in the values a board prints.
// Pure, so scripts/check-boards.mjs runs it directly. Design and reasoning: decision 0030.
import {
	addFractions,
	compareFractions,
	divideFractions,
	fraction,
	fractionSign,
	multiplyFractions,
	squareRoot,
	subtractFractions,
	toNumber,
	type Fraction,
} from '../boardMath.ts';
import { exactNumber, floatNumber, type BoardNumber } from '../functionCurve/numbers.ts';
import { withinView, type Vec2 } from '../vectorBoard/model.ts';
import type { GuessRow, LessonId, Measure } from './rankSetups.ts';

export type ExactVec = readonly [Fraction, Fraction];

const ZERO = fraction(0, 1);
const ONE = fraction(1, 1);
const TWO = fraction(2, 1);

/** Whole-number arrows, as the state holds them, for the exact functions below. */
export const exactArrows = (vectors: readonly Vec2[]): readonly ExactVec[] => vectors.map(([x, y]) => [fraction(x, 1), fraction(y, 1)]);

const subtractVec = (a: ExactVec, b: ExactVec): ExactVec => [subtractFractions(a[0], b[0]), subtractFractions(a[1], b[1])];
const sameVec = (a: ExactVec, b: ExactVec): boolean => a.every((entry, axis) => compareFractions(entry, b[axis]) === 0);

export const dotOf = (a: ExactVec, b: ExactVec): Fraction => addFractions(multiplyFractions(a[0], b[0]), multiplyFractions(a[1], b[1]));
export const squaredLengthOf = (v: ExactVec): Fraction => dotOf(v, v);
export const squaredDistanceOf = (a: ExactVec, b: ExactVec): Fraction => squaredLengthOf(subtractVec(a, b));
export const isZeroVec = (v: ExactVec): boolean => sameVec(v, [ZERO, ZERO]);

/** A cosine before its square root is taken: the dot product, and the product of the two squared lengths. */
export interface ExactCosine {
	readonly dot: Fraction;
	readonly squaredLengths: Fraction;
}

/** Null when either arrow is the zero vector, which has no direction. */
export function exactCosineOf(q: ExactVec, x: ExactVec): ExactCosine | null {
	const squaredLengths = multiplyFractions(squaredLengthOf(q), squaredLengthOf(x));
	return fractionSign(squaredLengths) === 0 ? null : { dot: dotOf(q, x), squaredLengths };
}

/** cos² with the cosine's own sign: it rises exactly as the cosine does, and it is always a Fraction. */
function signedSquare({ dot, squaredLengths }: ExactCosine): Fraction {
	const squared = divideFractions(multiplyFractions(dot, dot), squaredLengths);
	return fractionSign(dot) < 0 ? subtractFractions(ZERO, squared) : squared;
}

/** −1, 0 or 1, as a is less than, equal to or greater than b. */
export const compareCosines = (a: ExactCosine, b: ExactCosine): -1 | 0 | 1 => compareFractions(signedSquare(a), signedSquare(b));

/**
 * The cosine as the board prints it, or null when either arrow is the zero vector. It is exact when the product of the
 * squared lengths is the square of a fraction, even where neither length is: √2 × √8 = 4.
 */
export function cosineOf(q: ExactVec, x: ExactVec): BoardNumber | null {
	const cosine = exactCosineOf(q, x);
	if (!cosine) return null;
	const lengths = squareRoot(cosine.squaredLengths);
	return lengths.exact ? exactNumber(divideFractions(cosine.dot, lengths.value)) : floatNumber(toNumber(cosine.dot) / lengths.value);
}

/** The distance between two tips: its exact square, and the value the board prints. */
export function distanceOf(q: ExactVec, x: ExactVec): { squared: Fraction; value: BoardNumber } {
	const squared = squaredDistanceOf(q, x);
	const root = squareRoot(squared);
	return { squared, value: root.exact ? exactNumber(root.value) : floatNumber(root.value) };
}

/** How far a stored arrow's length-1 copy ends from the query's: 2 − 2 × cosine is the square of that distance. */
export interface UnitCopy {
	readonly cosine: BoardNumber;
	readonly squared: BoardNumber;
	readonly apart: BoardNumber;
}

/**
 * The stored arrows' copies of length 1, in order; null for the zero vector, which has none. The query needs a direction.
 * No copy's tip is given: it is rarely exact, and the board never prints one.
 */
export function unitCopiesOf([query, ...stored]: readonly ExactVec[]): readonly (UnitCopy | null)[] {
	if (isZeroVec(query)) throw new Error('VectorRank: the zero vector has no length-1 copy to compare with.');
	return stored.map((x) => {
		const cosine = cosineOf(query, x);
		if (!cosine) return null;
		if (cosine.kind === 'float') {
			const squared = 2 - 2 * cosine.value;
			return { cosine, squared: floatNumber(squared), apart: floatNumber(Math.sqrt(squared)) };
		}
		const squared = subtractFractions(TWO, multiplyFractions(TWO, cosine.value));
		const root = squareRoot(squared);
		return { cosine, squared: exactNumber(squared), apart: root.exact ? exactNumber(root.value) : floatNumber(root.value) };
	});
}

/** A Fraction that orders arrows exactly as the measure does, or null when the measure isn't defined. */
function orderOf(q: ExactVec, x: ExactVec, measure: Measure): Fraction | null {
	switch (measure) {
		case 'dot':
			return dotOf(q, x);
		case 'distance':
			return squaredDistanceOf(q, x);
		case 'cosine': {
			const cosine = exactCosineOf(q, x);
			return cosine && signedSquare(cosine);
		}
	}
}

/**
 * The stored arrows (1 is the first, 0 is the query) in groups of equal value, best group first. An arrow without a
 * value for the measure is left out.
 */
function groupsOf(arrows: readonly ExactVec[], measure: Measure, best: GuessRow['best']): readonly (readonly number[])[] {
	const [query, ...stored] = arrows;
	const scored = stored.flatMap((x, at) => {
		const order = orderOf(query, x, measure);
		return order ? [{ index: at + 1, order }] : [];
	});
	const toward = best === 'largest' ? -1 : 1;
	const sorted = [...scored].sort((a, b) => toward * compareFractions(a.order, b.order) || a.index - b.index);
	const startsGroup = (at: number) => at === 0 || compareFractions(sorted[at].order, sorted[at - 1].order) !== 0;
	const starts = sorted.flatMap((_, at) => (startsGroup(at) ? [at] : []));
	return starts.map((start, group) => sorted.slice(start, starts[group + 1]).map(({ index }) => index));
}

/** Every stored arrow that wins the row, ties kept; empty when none has a value. */
export const winnersOf = (arrows: readonly ExactVec[], row: Pick<GuessRow, 'measure' | 'best'>): readonly number[] => groupsOf(arrows, row.measure, row.best)[0] ?? [];

/** The stored arrows from most to least like the query: largest first, but nearest first for the distance. */
export const rankingOf = (arrows: readonly ExactVec[], measure: Measure): readonly (readonly number[])[] => groupsOf(arrows, measure, measure === 'distance' ? 'smallest' : 'largest');

/** The stored arrows whose cosine with the query isn't above `above`, one with no cosine included. */
export function outsideCrowd(arrows: readonly ExactVec[], above: Fraction): readonly number[] {
	const [query, ...stored] = arrows;
	const bound = signedSquare({ dot: above, squaredLengths: ONE });
	return stored.flatMap((x, at) => {
		const order = orderOf(query, x, 'cosine');
		return order && compareFractions(order, bound) > 0 ? [] : [at + 1];
	});
}

/** The average of every arrow, the query included. */
export function averageOf(arrows: readonly ExactVec[]): ExactVec {
	const count = fraction(arrows.length, 1);
	const mean = (axis: 0 | 1) => divideFractions(arrows.map((v) => v[axis]).reduce(addFractions), count);
	return [mean(0), mean(1)];
}

/** Every arrow moved back by the average. */
export function centeredOf(arrows: readonly ExactVec[]): readonly ExactVec[] {
	const average = averageOf(arrows);
	return arrows.map((v) => subtractVec(v, average));
}

/** True when every tip is on the board, its edge included. */
export const fitsBoard = (arrows: readonly ExactVec[]): boolean => arrows.every(([x, y]) => withinView([toNumber(x), toNumber(y)]));

/** The arrow that "Double x₃" moves. */
const DOUBLED_ARROW = 3;

const hasCosineOne = (arrows: readonly ExactVec[], index: number): boolean => {
	const cosine = exactCosineOf(arrows[0], arrows[index]);
	return cosine !== null && compareFractions(signedSquare(cosine), ONE) === 0;
};

/** Whether what a preset's lesson says is true of these arrows, next to the opening's. */
export function lessonHolds(lessonId: LessonId, arrows: readonly ExactVec[], opening: readonly ExactVec[]): boolean {
	const [query, ...stored] = arrows;
	const topOf = (measure: Measure) => rankingOf(arrows, measure)[0] ?? [];
	switch (lessonId) {
		case 'equal-lengths': {
			const lengths = stored.map(squaredLengthOf);
			const tops = [topOf('dot'), topOf('cosine'), topOf('distance')];
			return lengths.every((length) => compareFractions(length, lengths[0]) === 0) && tops.every((top) => top.length === 1 && top[0] === tops[0][0]);
		}
		case 'move-origin': {
			// One shift for every arrow keeps every distance.
			const shift = subtractVec(query, opening[0]);
			const before = rankingOf(opening, 'cosine')[0] ?? [];
			const after = topOf('cosine');
			return arrows.every((v, at) => sameVec(subtractVec(v, opening[at]), shift)) && after.length === 1 && !before.includes(after[0]);
		}
		case 'double-x3': {
			const dotWinners = topOf('dot');
			const onTheQuery = sameVec(arrows[DOUBLED_ARROW], query);
			return onTheQuery && hasCosineOne(arrows, DOUBLED_ARROW) && hasCosineOne(opening, DOUBLED_ARROW) && dotWinners.length > 1 && dotWinners.includes(DOUBLED_ARROW);
		}
	}
}
