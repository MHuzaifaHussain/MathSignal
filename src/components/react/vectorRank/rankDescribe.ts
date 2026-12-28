// Every string VectorRank shows or says, and what its plane marks: labels, the status line, readouts, verdicts, the
// table, control names, refusals and announcements. Each line is a SpokenLine built once from parts, so its spoken half
// is never worked out from the visible one, and every number comes from FunctionCurve's numbers.ts, the site's one
// rounding engine. Nothing here names an answer before Check. Pure, so scripts/check-boards.mjs pins the copy. Design
// and reasoning: decision 0030.
import { compareFractions, divideFractions, fraction, fractionSign, multiplyFractions, squareRoot, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import { capitalize, joinWords } from '../boardText.ts';
import { EQUALS, NO_BREAK_SPACE, PLUS, line, spokenSentences, type LinePart } from '../distributionBoard/spokenParts.ts';
import type { ValueTableData } from '../distributionBoard/ValueTable.tsx';
import { ROUNDED_VALUES_NOTE } from '../functionCurve/curveTable.ts';
import { exactNumber, numberLine, type BoardNumber } from '../functionCurve/numbers.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { TABLE_FOLD_LABEL, tableFoldAnnouncement } from '../guided/tableFold.ts';
import { VIEW_LIMIT, equals, lengthSquared, scale, type Vec2 } from '../vectorBoard/model.ts';
import type { Axis, Direction } from '../vectorBoard/state.ts';
import { rootSymbol } from '../vectorBoard/vectorNumbers.ts';
import { averageOf, centeredOf, cosineOf, distanceOf, dotOf, exactArrows, isZeroVec, outsideCrowd, rankingOf, squaredLengthOf, unitCopiesOf, winnersOf, type ExactVec, type UnitCopy } from './rankModel.ts';
import { getRankSetup, type ArrowName, type GuessRow, type LessonId, type Measure, type RankSetup, type RankSetupId } from './rankSetups.ts';
import { canMove, initialRankState, type RankAction, type RankRefusal, type RankState } from './rankState.ts';

const QUERY = 0;
const ORIGIN: ExactVec = [fraction(0, 1), fraction(0, 1)];

const TIMES: SpokenLine = { visible: ' × ', spoken: ' times ' };
const DOT: SpokenLine = { visible: ' · ', spoken: ' dot ' };
const DIVIDED_BY: SpokenLine = { visible: ' ÷ ', spoken: ' divided by ' };
/** The result of a formula: a second " equals " in one sentence would lose the listener. */
const WHICH_EQUALS: SpokenLine = { visible: ' = ', spoken: ', which equals ' };
/** Before a rounded value, whose own "≈" is said "about". */
const PAUSE_BEFORE_ABOUT: SpokenLine = { visible: ' ', spoken: ', ' };
const TIE: SpokenLine = { visible: ' (tie)', spoken: ', a tie' };

const AVERAGE_NAME: SpokenLine = { visible: 'the average', spoken: 'the average' };

const setupOf = (state: RankState): RankSetup => getRankSetup(state.setupId);
const nameOf = (setup: RankSetup, index: number): ArrowName => (index === QUERY ? setup.names.query : setup.names.stored[index - 1]);
const storedIndices = (setup: RankSetup): readonly number[] => setup.names.stored.map((_, at) => at + 1);
/** The boards that score animals against cat; three-scores compares plain arrows by every measure. */
const comparesAnimals = (setup: RankSetup): boolean => setup.ranking !== null;

// ---- Parts of a line ----

const joined = (parts: readonly SpokenLine[], visible: string, spoken = visible): SpokenLine => ({
	visible: parts.map((part) => part.visible).join(visible),
	spoken: parts.map((part) => part.spoken).join(spoken),
});
const named = (names: readonly ArrowName[]): SpokenLine => ({ visible: joinWords(names.map((name) => name.visible)), spoken: joinWords(names.map((name) => name.spoken)) });
/** One arrow, or every arrow that shares a place: "x₂ and x₃ (tie)" / "x 2 and x 3, a tie". */
const tied = (setup: RankSetup, indices: readonly number[]): SpokenLine => {
	const names = named(indices.map((index) => nameOf(setup, index)));
	return indices.length === 1 ? names : line(names, TIE);
};

const exactLine = (value: Fraction): SpokenLine => numberLine(exactNumber(value));
/** A factor in a product: "(−4)" is said "minus 4". */
const factorLine = (value: Fraction): SpokenLine => {
	const { visible, spoken } = exactLine(value);
	return fractionSign(value) < 0 ? { visible: `(${visible})`, spoken } : { visible, spoken };
};
/** "(3, −1)" / "3, minus 1". */
function pairLine([x, y]: ExactVec): SpokenLine {
	const [first, second] = [exactLine(x), exactLine(y)];
	return { visible: `(${first.visible}, ${second.visible})`, spoken: `${first.spoken}, ${second.spoken}` };
}

/** A length or a distance: its exact square, and its value. */
type Size = ReturnType<typeof distanceOf>;
const lengthOf = (v: ExactVec): Size => distanceOf(ORIGIN, v);
const isWhole = (value: Fraction): boolean => value.denominator === 1;

/** The exact root of a whole number: "5", or "√13" / "the square root of 13". Radicands are never simplified. */
function rootLine(squared: Fraction): SpokenLine {
	const root = squareRoot(squared);
	return root.exact ? exactLine(root.value) : { visible: rootSymbol(squared.numerator), spoken: `the square root of ${squared.numerator}` };
}

/** "5" or "√13 ≈ 3.6056". A fraction under the root is left out, since only its value says anything: "≈ 2.1633". */
function sizeLine({ squared, value }: Size): SpokenLine {
	if (value.kind === 'exact' || !isWhole(squared)) return numberLine(value);
	return line(rootLine(squared), PAUSE_BEFORE_ABOUT, numberLine(value));
}

/** "12 ÷ (4 × √10) ≈ 0.9487" / "12 divided by the product of 4 and the square root of 10, about 0.9487". */
function cosineFormula(q: ExactVec, x: ExactVec, cosine: BoardNumber): SpokenLine {
	const [first, second] = [rootLine(squaredLengthOf(q)), rootLine(squaredLengthOf(x))];
	const product = { visible: `(${first.visible} × ${second.visible})`, spoken: `the product of ${first.spoken} and ${second.spoken}` };
	return line(exactLine(dotOf(q, x)), DIVIDED_BY, product, cosine.kind === 'exact' ? WHICH_EQUALS : PAUSE_BEFORE_ABOUT, numberLine(cosine));
}

// ---- What the plane draws ----

/**
 * The arrows the current view is about, the query first: whole numbers, or fifths once the average is subtracted. The
 * length-1 view draws copies instead (planeLabels), but its table still lists these.
 */
export function drawnArrows(state: RankState): readonly ExactVec[] {
	const arrows = exactArrows(state.arrows);
	return state.view === 'center' ? centeredOf(arrows) : arrows;
}

const planePoint = ([x, y]: ExactVec): Vec2 => [toNumber(x), toNumber(y)];

/** A length of 1 is drawn 4 grid squares long, so the copies fill the plane and share its grid, labels and frame. */
export const UNIT_LENGTH = 4;

/** Where the length-1 copy of an arrow ends. Worked out from its slope, so that arrows of one direction get one tip. */
function unitTip([x, y]: ExactVec): Vec2 {
	const way = fractionSign(x) || 1;
	const slope = fractionSign(x) === 0 ? null : divideFractions(y, x);
	const direction: Vec2 = slope ? [way * slope.denominator, way * slope.numerator] : [0, fractionSign(y)];
	return scale(UNIT_LENGTH / Math.sqrt(lengthSquared(direction)), direction);
}

/** The average's arrow is drawn while its switch is off. With the switch on, the average is the origin. */
const averageDrawn = (state: RankState): ExactVec | null => (state.checked && setupOf(state).view === 'center' && state.view === 'arrows' ? averageOf(drawnArrows(state)) : null);

const onlyOne = (indices: readonly number[]): number | null => (indices.length === 1 ? indices[0] : null);

/** The one ochre element, "look here". */
export type OchreMark = { kind: 'arrow'; index: number } | { kind: 'segment'; from: Vec2; to: Vec2 } | { kind: 'average'; tip: Vec2 } | { kind: 'circle'; radius: number };

/**
 * Before Check, the query. After it: the segment from the nearest tip to the query's, the circle the length-1 copies end
 * on, the average while its switch is off, else the most similar arrow. Null when that is a tie, has no size, or isn't defined.
 */
export function ochreOf(state: RankState): OchreMark | null {
	const setup = setupOf(state);
	const arrows = drawnArrows(state);
	if (!state.checked) return isZeroVec(arrows[QUERY]) ? null : { kind: 'arrow', index: QUERY };
	if (state.view === 'unit') return { kind: 'circle', radius: UNIT_LENGTH };
	if (!comparesAnimals(setup)) {
		const nearest = onlyOne(winnersOf(arrows, { measure: 'distance', best: 'smallest' }));
		if (nearest === null || equals(state.arrows[nearest], state.arrows[QUERY])) return null;
		return { kind: 'segment', from: planePoint(arrows[nearest]), to: planePoint(arrows[QUERY]) };
	}
	const average = averageDrawn(state);
	if (average) return isZeroVec(average) ? null : { kind: 'average', tip: planePoint(average) };
	const index = onlyOne(winnersOf(arrows, { measure: 'cosine', best: 'largest' }));
	return index === null ? null : { kind: 'arrow', index };
}

/** True when both have a direction and it is the same one. */
function pointAlike(a: ExactVec, b: ExactVec): boolean {
	const cross = subtractFractions(multiplyFractions(a[0], b[1]), multiplyFractions(a[1], b[0]));
	return fractionSign(cross) === 0 && fractionSign(dotOf(a, b)) > 0;
}
const compareLengths = (a: ExactVec, b: ExactVec): -1 | 0 | 1 => compareFractions(squaredLengthOf(a), squaredLengthOf(b));

/**
 * The stored arrows that need a plane-colored casing under their dashes, because they lie on the query and are no longer
 * than it: dashed ink over solid ink would vanish. Length-1 copies are all equally long. Another stored arrow never
 * counts, and an ochre one shows by itself.
 */
export function casedArrows(state: RankState): readonly number[] {
	if (!state.checked) return [];
	const arrows = drawnArrows(state);
	const ochre = ochreOf(state);
	return storedIndices(setupOf(state)).filter((index) => {
		if (ochre?.kind === 'arrow' && ochre.index === index) return false;
		return pointAlike(arrows[index], arrows[QUERY]) && (state.view === 'unit' || compareLengths(arrows[index], arrows[QUERY]) <= 0);
	});
}

export interface TipLabel {
	/** The arrow it names: 0 is the query. */
	index: number;
	text: string;
	tip: Vec2;
}

/** One label per drawn arrow, named at its tip. rankLayout.ts finds each a place. A zero vector has no length-1 copy. */
export function planeLabels(state: RankState): readonly TipLabel[] {
	const setup = setupOf(state);
	const isUnit = state.view === 'unit';
	return drawnArrows(state).flatMap((v, index) => (isUnit && isZeroVec(v) ? [] : [{ index, text: nameOf(setup, index).visible, tip: isUnit ? unitTip(v) : planePoint(v) }]));
}

/** The handles in drawing order, stored arrows first, so on a shared spot the pointer takes the query's. Spoken only. */
export function handlesFor(state: RankState): readonly { index: number; label: string }[] {
	if (!canMove(state)) return [];
	const setup = setupOf(state);
	return [...storedIndices(setup), QUERY].map((index) => {
		const { spoken } = nameOf(setup, index);
		return { index, label: `Tip of ${comparesAnimals(setup) ? `${spoken}'s arrow` : spoken}. To move it with buttons, choose ${spoken} under Move` };
	});
}

/** After Check. "Three rankings" is left out over the length-1 copies, whose three rankings are one, and while one of them is empty, or two put the arrows in the same order. */
export function chalkNote(state: RankState): RankSetup['chalk'] | null {
	const setup = setupOf(state);
	if (!state.checked || state.view === 'unit') return null;
	if (comparesAnimals(setup)) return setup.chalk;
	const rankings = setup.readout.map((measure) => rankingOf(drawnArrows(state), measure));
	const orders = new Set(rankings.map((ranking) => JSON.stringify(ranking)));
	return rankings.every((ranking) => ranking.length > 0) && orders.size === rankings.length ? setup.chalk : null;
}

// ---- Board label and status line ----

const VIEW_LABELS: Readonly<Record<NonNullable<RankSetup['view']>, string>> = { unit: 'Scale to length 1', center: 'Subtract the average' };
const turnOff = (view: NonNullable<RankSetup['view']>): string => `Turn off ${VIEW_LABELS[view]} to move the arrows.`;
/** A hyphen can be read out as "dash" or "minus". */
const LENGTH_1: SpokenLine = { visible: 'length-1', spoken: 'length 1' };

interface SetupWords {
	/** What the plane shows and asks before Check, in the board's label. */
	label: (setup: RankSetup) => SpokenLine;
	/** The status line's question, after the coordinates. */
	question: string;
	noPick: string;
}

const WORDS: Readonly<Record<RankSetupId, SetupWords>> = {
	'three-scores': {
		label: (setup) => line('A query arrow q and three stored arrows, ', named(setup.names.stored), '. Pick a winner in each row under the plane, then press Check.'),
		question: "Pick the stored arrow with the largest dot product with q, the one with the largest cosine similarity, and the one whose tip is nearest q's tip, then press Check.",
		noPick: 'Pick a winner in all three rows first.',
	},
	'animal-map': {
		label: () => line('Five animals as arrows from the origin: cat and four others. Pick the animal most similar to cat and the one least similar, then press Check.'),
		question: 'Which animal points most nearly the same way as cat, and which most nearly the opposite way? Pick in both rows, then press Check.',
		noPick: 'Pick an animal in both rows first.',
	},
	'shared-offset': {
		label: () => line('The five animals, every arrow moved by the same amount. Pick the animal with the largest cosine similarity with cat, then press Check.'),
		question: 'Which animal has the largest cosine similarity with cat? Pick one, then press Check.',
		noPick: 'Pick an animal first.',
	},
};

/** The board's name for assistive technology, and its instructions. */
export function boardLabel(state: RankState): SpokenLine {
	const setup = setupOf(state);
	if (!state.checked) return WORDS[setup.id].label(setup);
	if (state.view === 'unit') return line('The ', LENGTH_1, ` copies of q and the three stored arrows, on the circle of radius 1. ${turnOff('unit')}`);
	if (!comparesAnimals(setup)) return line('A query arrow q and three stored arrows. Drag any tip, or choose an arrow under Move and use its step buttons; or try a preset.');
	if (state.view === 'center') return line(`Five animals as arrows, every one moved back by the average. ${turnOff('center')}`);
	if (setup.view !== 'center') return line('Five animals as arrows. Drag any tip, or choose an animal under Move and use its step buttons.');
	// Once the reader has moved one arrow, they no longer share the setup's move.
	const shared = state.arrows.every((v, index) => equals(v, initialRankState(setup.id).arrows[index]));
	return line(`Five animals as arrows${shared ? ', every one moved by the same amount' : ''}. Drag any tip, choose an animal under Move, or subtract the average.`);
}

export function statusLine(state: RankState): SpokenLine {
	const setup = setupOf(state);
	if (!state.checked) {
		const [query, ...stored] = drawnArrows(state).map((v, index) => line(nameOf(setup, index), EQUALS, pairLine(v)));
		return line(query, '. ', joined(stored, ', ', '; '), `. ${WORDS[setup.id].question}`);
	}
	if (state.view !== 'arrows') return line(turnOff(state.view));
	if (!comparesAnimals(setup)) return line('Move any arrow, or try a preset.');
	return line(setup.view === 'center' ? "Move any animal's arrow, or subtract the average." : "Move any animal's arrow.");
}

// ---- Readouts ----

/** "Largest dot product: x₂. Largest cosine similarity: x₃. Nearest tip: x₁." */
function winnerLine(setup: RankSetup, arrows: readonly ExactVec[]): SpokenLine {
	const clauses = setup.rows.map((row) => {
		const winners = winnersOf(arrows, row);
		return line(`${row.legend}: `, winners.length === 0 ? 'none' : tied(setup, winners), '.');
	});
	return joined(clauses, ' ');
}

/** "By cosine with cat: dog, goldfish, shark. lion is the zero vector." Null when cat has no direction. */
function rankingLine(setup: RankSetup, arrows: readonly ExactVec[], measure: Measure): SpokenLine | null {
	if (isZeroVec(arrows[QUERY])) return null;
	const groups = rankingOf(arrows, measure);
	const hasTie = groups.some((group) => group.length > 1);
	const order = joined(groups.map((group) => tied(setup, group)), ', ', hasTie ? '; ' : ', ');
	const zeros = storedIndices(setup).filter((index) => isZeroVec(arrows[index]));
	const ending = zeros.length === 1 ? ' is the zero vector.' : ' are zero vectors.';
	return line('By cosine with cat: ', groups.length === 0 ? 'none' : order, '.', ...(zeros.length === 0 ? [] : [' ', named(zeros.map((index) => nameOf(setup, index))), ending]));
}

/** Who comes first, by each row's measure or by the setup's one ranking. */
function placesLine(setup: RankSetup, arrows: readonly ExactVec[]): SpokenLine | null {
	return setup.ranking ? rankingLine(setup, arrows, setup.ranking) : winnerLine(setup, arrows);
}

const AXES_BY_INDEX: readonly Axis[] = ['x', 'y'];
const DIRECTION_WORDS: Readonly<Record<Axis, Readonly<Record<Direction, string>>>> = { x: { 1: 'east', [-1]: 'west' }, y: { 1: 'north', [-1]: 'south' } };

/** "3 west", or "3 west and 1 north". */
function shiftWords(from: Vec2, to: Vec2): string {
	const steps = AXES_BY_INDEX.flatMap((axis, at) => {
		const change = to[at] - from[at];
		return change === 0 ? [] : [`${Math.abs(change)} ${DIRECTION_WORDS[axis][change > 0 ? 1 : -1]}`];
	});
	return joinWords(steps);
}

/** What a preset shows. A preset can follow any other, so its changes are told against Start, never against "before". */
function lessonLine(setup: RankSetup, lesson: LessonId, state: RankState): SpokenLine {
	const arrows = drawnArrows(state);
	const winners = (measure: Measure) => rankingOf(arrows, measure)[0];
	const nearest = winners('distance')[0];
	switch (lesson) {
		case 'equal-lengths':
			return line('Every stored arrow has length ', sizeLine(lengthOf(arrows[nearest])), ', so the three measures agree: ', nameOf(setup, nearest), ' wins all three.');
		case 'move-origin': {
			const shift = shiftWords(initialRankState(setup.id).arrows[QUERY], state.arrows[QUERY]);
			const picked = nameOf(setup, winners('cosine')[0]);
			return line(`Compared with Start, every arrow moved ${shift}. The distances are the same; the dot product and cosine changed, and cosine now picks `, picked, '.');
		}
		case 'double-x3': {
			const others = winners('dot').filter((index) => index !== nearest);
			const dot = exactLine(dotOf(arrows[QUERY], arrows[nearest]));
			const rivals = named(others.map((index) => nameOf(setup, index)));
			return line('Compared with Start, ', nameOf(setup, nearest), " now ends on q's tip: distance 0, cosine still 1, and its dot product, ", dot, ', ties ', rivals, "'s.");
		}
	}
}

function presetLesson(state: RankState): SpokenLine | null {
	const setup = setupOf(state);
	const lesson = setup.presets.find(({ id }) => id === state.activePreset)?.lesson;
	return state.checked && lesson ? lessonLine(setup, lesson, state) : null;
}

/** Arrows that point the same way and are equally long, by index: on the plane they are one arrow. */
interface SameArrow {
	indices: readonly number[];
	v: ExactVec;
}

/** The drawn arrows with those that are the same put together, in the order of their first. The zero vector points nowhere. */
function sameArrows(arrows: readonly ExactVec[]): readonly SameArrow[] {
	const isSame = (a: ExactVec, b: ExactVec) => pointAlike(a, b) && compareLengths(a, b) === 0;
	return arrows.flatMap((v, first) => {
		if (isZeroVec(v) || arrows.slice(0, first).some((earlier) => isSame(earlier, v))) return [];
		return [{ indices: arrows.flatMap((other, index) => (isSame(other, v) ? [index] : [])), v }];
	});
}

/** "dog", or "lion, goldfish and dog": the later arrows first, as "x₃ and q" names the query last. */
const namesOf = (setup: RankSetup, { indices }: SameArrow): SpokenLine => named([...indices].reverse().map((index) => nameOf(setup, index)));
const liesOn = ({ indices }: SameArrow): string => (indices.length === 1 ? ' lies on ' : ' lie on ');

/**
 * Which drawn arrows are one arrow, and which lie on another, since on the plane one hides part of the other. One sentence
 * for all that are the same, and one for each two places in a line; a longer stack is named by its first arrow. A stack
 * that is also the average is left to averageLines, whose sentence names all of them.
 */
function overlapLines(setup: RankSetup, arrows: readonly ExactVec[], average: ExactVec | null): readonly SpokenLine[] {
	const stacks = sameArrows(arrows);
	const isAverage = (v: ExactVec) => average !== null && pointAlike(v, average) && compareLengths(v, average) === 0;
	return stacks.flatMap((stack, at) => [
		...(stack.indices.length > 1 && !isAverage(stack.v) ? [line(namesOf(setup, stack), ' are the same arrow.')] : []),
		...stacks.slice(at + 1).filter(({ v }) => pointAlike(stack.v, v)).map((other) => {
			const [short, long] = compareLengths(stack.v, other.v) < 0 ? [stack, other] : [other, stack];
			return line(namesOf(setup, short), liesOn(short), nameOf(setup, long.indices[0]), "'s arrow.");
		}),
	]);
}

/** The average's own line, and which arrows it shares a direction with. Its arrow is the only one the plane doesn't name. */
function averageLines(setup: RankSetup, arrows: readonly ExactVec[], average: ExactVec): { value: SpokenLine; overlaps: readonly SpokenLine[] } {
	if (isZeroVec(average)) return { value: line('The average of the five vectors is ', pairLine(average), ', so there is nothing to subtract.'), overlaps: [] };
	const overlaps = sameArrows(arrows).filter(({ v }) => pointAlike(v, average)).map((stack) => {
		const order = compareLengths(stack.v, average);
		if (order === 0) return line(named([...[...stack.indices].reverse().map((index) => nameOf(setup, index)), AVERAGE_NAME]), ' are the same arrow.');
		return order < 0 ? line(namesOf(setup, stack), liesOn(stack), 'the average arrow.') : line('The average arrow lies on ', nameOf(setup, stack.indices[0]), "'s arrow.");
	});
	return { value: line('The arrow without a name is the average of the five vectors: ', pairLine(average), '.'), overlaps };
}

function movedBackLine(state: RankState): SpokenLine {
	const average = averageOf(exactArrows(state.arrows));
	return line('Average of the five vectors: ', pairLine(average), isZeroVec(average) ? ', so no arrow moved.' : '. Every arrow moved back by it.');
}

const othersOf = (setup: RankSetup): string => (comparesAnimals(setup) ? 'animal' : 'arrow');

/** "q = (4, 0), length 4." */
function queryLine(setup: RankSetup, query: ExactVec): SpokenLine {
	const name = nameOf(setup, QUERY);
	if (isZeroVec(query)) return line(name, ` is the zero vector, so no ${othersOf(setup)} has a cosine similarity with it.`);
	return line(name, EQUALS, pairLine(query), ', length ', sizeLine(lengthOf(query)), '.');
}

/** "x₁ = (3, 1): q · x₁ = 4 × 3 + 0 × 1 = 12. Cosine 12 ÷ (4 × √10) ≈ 0.9487. Distance to q's tip √2 ≈ 1.4142." */
function storedLine(name: ArrowName, q: ExactVec, x: ExactVec): SpokenLine {
	const distance = sizeLine(distanceOf(q, x));
	if (isZeroVec(x)) return line(name, " is the zero vector: no direction, so no cosine similarity. Its dot product with q is 0 and its distance to q's tip is ", distance, '.');
	const terms = line(factorLine(q[0]), TIMES, factorLine(x[0]), PLUS, factorLine(q[1]), TIMES, factorLine(x[1]));
	const cosine = cosineOf(q, x);
	const cosineSentence: readonly LinePart[] = cosine ? [{ visible: ' Cosine ', spoken: ' Cosine: ' }, cosineFormula(q, x, cosine), '.'] : [];
	return line(
		...[name, EQUALS, pairLine(x), ': q', DOT, name, EQUALS, terms, WHICH_EQUALS, exactLine(dotOf(q, x)), '.'],
		...cosineSentence,
		...[{ visible: " Distance to q's tip ", spoken: " Distance to q's tip: " }, distance, '.'],
	);
}

/**
 * "dog (1, 1): cosine with cat 3 ÷ (√5 × √2) ≈ 0.9487. Distance from cat 1." Without `formula` only the value, because
 * fifths under square roots are harder to read than the number they give.
 */
function animalLine(name: ArrowName, cat: ExactVec, x: ExactVec, formula: boolean): SpokenLine {
	const distance = sizeLine(distanceOf(cat, x));
	if (isZeroVec(x)) return line(name, ' is the zero vector: no direction, so no cosine similarity with cat. Its distance from cat is ', distance, '.');
	const start = line(name, { visible: ' ', spoken: ' at ' }, pairLine(x), ': ');
	const cosine = cosineOf(cat, x);
	if (!cosine) return line(start, { visible: 'distance from cat ', spoken: 'distance from cat, ' }, distance, '.');
	const value = formula ? cosineFormula(cat, x, cosine) : numberLine(cosine);
	return line(start, { visible: 'cosine with cat ', spoken: 'cosine with cat, ' }, value, { visible: '. Distance from cat ', spoken: '. Distance from cat: ' }, distance, '.');
}

/** An exact cosine inside a formula: "0.8", "(−1)", or "(9/41)" where the decimals never end. */
function cosineFactor(cosine: Fraction): SpokenLine {
	if (!exactLine(cosine).visible.includes('≈')) return factorLine(cosine);
	const { numerator, denominator } = cosine;
	return { visible: `(${numerator < 0 ? '−' : ''}${Math.abs(numerator)}/${denominator})`, spoken: `${numerator < 0 ? 'minus ' : ''}${Math.abs(numerator)} over ${denominator}` };
}

/**
 * "x₂: the length-1 copies are about 0.6325 apart. That distance squared is 2 − 2 × 0.8 = 0.4." A rounded cosine is
 * named and not printed, so that no rounded number stands in an equation.
 */
function unitCopyLine(name: ArrowName, copy: UnitCopy | null): SpokenLine {
	if (!copy) return line(name, ' is the zero vector, so it has no ', LENGTH_1, ' copy.');
	const { cosine, squared, apart } = copy;
	const distance = apart.kind === 'exact' ? numberLine(apart) : numberLine(apart).spoken;
	const factor = cosine.kind === 'exact' ? cosineFactor(cosine.value) : { visible: 'cosine', spoken: 'the cosine' };
	const formula = line({ visible: '2 − 2', spoken: '2 minus 2' }, TIMES, factor, squared.kind === 'exact' ? WHICH_EQUALS : PAUSE_BEFORE_ABOUT, numberLine(squared));
	return line(name, ': the ', LENGTH_1, ' copies are ', distance, ' apart. That distance squared is ', formula, '.');
}

/** What the length-1 view says: the order of the distances there is the order of the cosines. A preset's lesson is about the arrows, so it isn't here. */
function unitReadouts(setup: RankSetup, arrows: readonly ExactVec[]): readonly SpokenLine[] {
	const winners = winnersOf(arrows, { measure: 'cosine', best: 'largest' });
	if (winners.length === 0) return [line('No stored arrow has a ', LENGTH_1, ' copy: every one is the zero vector.')];
	const nearest = winners.length === 1 ? "nearest copy to q's belongs to the arrow" : "nearest copies to q's belong to the arrows";
	return [line(`Every copy has length 1, so the ${nearest} with the largest cosine similarity: `, tied(setup, winners), '.'), ...unitCopiesOf(arrows).map((copy, at) => unitCopyLine(nameOf(setup, at + 1), copy))];
}

/**
 * The lines under the plane, none before Check. Who comes first opens them, because once the verdict is gone it is the
 * only line that says so; the arithmetic comes last.
 */
export function readoutLines(state: RankState): readonly SpokenLine[] {
	if (!state.checked) return [];
	const setup = setupOf(state);
	const arrows = drawnArrows(state);
	if (state.view === 'unit') return unitReadouts(setup, arrows);
	const [query, ...stored] = arrows;
	const places = placesLine(setup, arrows);
	const lesson = presetLesson(state);
	const averageArrow = averageDrawn(state);
	const average = averageArrow && averageLines(setup, arrows, averageArrow);
	const allWhole = arrows.every((v) => v.every(isWhole));
	return [
		...(state.view === 'center' ? [movedBackLine(state)] : []),
		...(places ? [places] : []),
		...(lesson ? [lesson] : []),
		...(average ? [average.value] : []),
		...overlapLines(setup, arrows, averageArrow),
		...(average?.overlaps ?? []),
		queryLine(setup, query),
		...stored.map((x, at) => {
			const name = nameOf(setup, at + 1);
			return comparesAnimals(setup) ? animalLine(name, query, x, allWhole) : storedLine(name, query, x);
		}),
	];
}

// ---- The verdict ----

/** By how many rows there are, then by how many matched. */
const LEADS: Readonly<Record<number, readonly string[]>> = {
	1: ['Not quite.', 'Yes.'],
	2: ['Neither.', '1 of 2.', 'Yes, both.'],
	3: ['None of the three.', '1 of 3.', '2 of 3.', 'Yes, all three.'],
};

const MEASURE_NAMES: Readonly<Record<Measure, string>> = { dot: 'the dot product', cosine: 'cosine similarity', distance: 'the distance' };

/** "Least similar", from the legend "Least similar to cat". */
const shortLegend = (row: GuessRow): string => row.legend.replace(/ to cat$/, '');

/** A row's name inside the verdict: "the dot product", "most similar". */
const rowName = (row: GuessRow): string => (row.clause === 'picks' ? MEASURE_NAMES[row.measure] : shortLegend(row).toLowerCase());

/** "x₂ (16)" / "x 2, with 16". */
function pickedValue(row: GuessRow, q: ExactVec, x: ExactVec): SpokenLine {
	const inBrackets = (value: SpokenLine): SpokenLine => ({ visible: ` (${value.visible})`, spoken: `, with ${value.spoken}` });
	switch (row.measure) {
		case 'dot':
			return inBrackets(exactLine(dotOf(q, x)));
		case 'distance':
			return inBrackets(sizeLine(distanceOf(q, x)));
		case 'cosine': {
			const cosine = definedCosine(q, x);
			const along = cosine.kind === 'exact' && compareFractions(cosine.value, fraction(1, 1)) === 0;
			return inBrackets(line(numberLine(cosine), along ? { visible: ': it points exactly along q', spoken: ', since it points exactly along q' } : ''));
		}
	}
}

function definedCosine(q: ExactVec, x: ExactVec): BoardNumber {
	const cosine = cosineOf(q, x);
	if (!cosine) throw new Error('VectorRank: the verdict needs a cosine, but an arrow is the zero vector.');
	return cosine;
}

/** The one winner of a row where Check judges it, at the opening (validateRankSetup allows no tie there). */
const winnerAt = (arrows: readonly ExactVec[], row: GuessRow): number => winnersOf(arrows, row)[0];

/** A list whose spoken items are told apart by semicolons, because each holds a comma of its own. */
function listOf(items: readonly SpokenLine[]): SpokenLine {
	if (items.length === 1) return items[0];
	return line(joined(items.slice(0, -1), ', ', '; '), { visible: ' and ', spoken: '; and ' }, items[items.length - 1]);
}

const inParentheses = (before: string, value: SpokenLine): SpokenLine => ({ visible: ` (${before}${value.visible})`, spoken: `, ${before}${value.spoken}` });

/** "The dot product picks x₂ (16), cosine similarity picks x₃ (…) and the distance picks x₁ (…)." */
function picksAnswer(setup: RankSetup, arrows: readonly ExactVec[]): SpokenLine {
	const clauses = setup.rows.map((row, at) => {
		const winner = winnerAt(arrows, row);
		const name = at === 0 ? capitalize(rowName(row)) : rowName(row);
		return line(`${name} picks `, nameOf(setup, winner), pickedValue(row, arrows[QUERY], arrows[winner]));
	});
	return line(listOf(clauses), '.');
}

/** "Most similar to cat: dog (cosine ≈ 0.9487). Least similar: shark (cosine −0.8)." */
function valueAnswer(setup: RankSetup, arrows: readonly ExactVec[]): SpokenLine {
	const sentences = setup.rows.map((row, at) => {
		const winner = winnerAt(arrows, row);
		const value = numberLine(definedCosine(arrows[QUERY], arrows[winner]));
		return line(`${at === 0 ? row.legend : shortLegend(row)}: `, nameOf(setup, winner), inParentheses('cosine ', value), '.');
	});
	return joined(sentences, ' ');
}

/** "Largest cosine with cat: lion (≈ 0.9939), just ahead of dog (≈ 0.9910). Every animal but goldfish …" */
function runnerUpAnswer(setup: RankSetup, arrows: readonly ExactVec[]): SpokenLine {
	const [row] = setup.rows;
	const [[winner], [second]] = rankingOf(arrows, row.measure);
	const scored = (index: number) => line(nameOf(setup, index), inParentheses('', numberLine(definedCosine(arrows[QUERY], arrows[index]))));
	const first = line(`${row.legend}: `, scored(winner), ', just ahead of ', scored(second), '.');
	if (!setup.crowd) return first;
	const [outside] = outsideCrowd(arrows, setup.crowd.above);
	return line(first, ' Every animal but ', nameOf(setup, outside), ' now scores above ', exactLine(setup.crowd.above), '.');
}

const ANSWERS = { picks: picksAnswer, value: valueAnswer, 'runner-up': runnerUpAnswer } as const;

/** Which rows were missed and what was picked there, or null. The rows leave at Check, so nothing else says it. */
function missedLine(setup: RankSetup, state: RankState, arrows: readonly ExactVec[]): SpokenLine | null {
	const missed = setup.rows.flatMap((row, at) => {
		const pick = state.picks[at];
		return pick === null || winnersOf(arrows, row).includes(pick) ? [] : [{ row, pick: nameOf(setup, pick) }];
	});
	if (missed.length === 0) return null;
	if (setup.rows.length === 1) return line('You picked ', missed[0].pick, '.');
	const items = missed.map(({ row, pick }) => line(rowName(row), { visible: ` (you picked ${pick.visible})`, spoken: `, where you picked ${pick.spoken}` }));
	return line('Missed: ', listOf(items), '.');
}

/** The verdict: how many picks matched, the answer, and what was missed. Null while there is none. */
export function feedbackLine(state: RankState): SpokenLine | null {
	if (!state.feedback) return null;
	const setup = setupOf(state);
	const arrows = drawnArrows(state);
	const missed = missedLine(setup, state, arrows);
	const parts = [line(LEADS[setup.rows.length][state.feedback.matched]), ANSWERS[setup.rows[0].clause](setup, arrows), ...(missed ? [missed] : [])];
	return joined(parts, ' ');
}

// ---- Controls ----

export const CHECK_LABEL = 'Check';
export const MOVE_LEGEND = 'Move';

export const rowLegends = (setup: RankSetup): readonly string[] => setup.rows.map((row) => row.legend);
/** Each guess row's options, the stored arrows. */
export const rowOptions = (setup: RankSetup): readonly SpokenLine[] => setup.names.stored;
/** The Move choice's options: the query, then the stored arrows, so an option's place is its arrow's index. */
export const moverOptions = (setup: RankSetup): readonly SpokenLine[] => [setup.names.query, ...setup.names.stored];

export interface PresetControl {
	id: string;
	label: SpokenLine;
	pressed: boolean;
}

/** A label from the setup, with each arrow in it said by its spoken name: "Double x₃" / "Double x 3". */
const presetLabel = (setup: RankSetup, label: string): SpokenLine => ({
	visible: label,
	spoken: setup.names.stored.reduce((text, name) => text.replaceAll(name.visible, name.spoken), label),
});

/** The presets, which wait for Check. */
export function presetsFor(state: RankState): readonly PresetControl[] {
	if (!state.checked) return [];
	const setup = setupOf(state);
	return setup.presets.map(({ id, label }) => ({ id, label: presetLabel(setup, label), pressed: id === state.activePreset }));
}

/**
 * The view switch's name, or null where there is no switch: before Check, and on a setup with one view. Its number stays
 * with the word before it, or a narrow button leaves "1" alone on a line, where it reads as an l (decision 0037).
 */
export function viewSwitchLabel(state: RankState): string | null {
	const { view } = setupOf(state);
	return state.checked && view ? VIEW_LABELS[view].replace(' 1', `${NO_BREAK_SPACE}1`) : null;
}

/** Over the step buttons, for the eye only: "x (east)" and "y (north)". */
export const STEPPER_HEADERS: Readonly<Record<Axis, string>> = { x: `x (${DIRECTION_WORDS.x[1]})`, y: `y (${DIRECTION_WORDS.y[1]})` };

const moverName = (state: RankState): string => nameOf(setupOf(state), state.mover).spoken;

/** "Move x 2 east". Spoken only, like the group's name. */
export const stepperName = (state: RankState, axis: Axis, direction: Direction): string => `Move ${moverName(state)} ${DIRECTION_WORDS[axis][direction]}`;
/** "Move x 2 east or west". */
export const stepperGroupName = (state: RankState, axis: Axis): string => `Move ${moverName(state)} ${DIRECTION_WORDS[axis][1]} or ${DIRECTION_WORDS[axis][-1]}`;

/** A control the tray shows now. `options` names what a choice offers. */
export type RankControl =
	| { kind: 'row' | 'move'; name: SpokenLine; options: readonly SpokenLine[] }
	| { kind: 'step' | 'check' | 'switch' | 'preset' | 'table'; name: SpokenLine };

/** Every control on the board now, in reading order, so the checks can see that nothing opens before Check. */
export function controlsFor(state: RankState): readonly RankControl[] {
	const setup = setupOf(state);
	const table: RankControl = { kind: 'table', name: line(TABLE_FOLD_LABEL) };
	if (!state.checked) {
		const rows = setup.rows.map((row): RankControl => ({ kind: 'row', name: line(row.legend), options: rowOptions(setup) }));
		return [...rows, { kind: 'check', name: line(CHECK_LABEL) }, table];
	}
	const steps = AXES_BY_INDEX.flatMap((axis) => ([-1, 1] as const).map((direction): RankControl => ({ kind: 'step', name: line(stepperName(state, axis, direction)) })));
	const moving: readonly RankControl[] = canMove(state) ? [{ kind: 'move', name: line(MOVE_LEGEND), options: moverOptions(setup) }, ...steps] : [];
	const label = viewSwitchLabel(state);
	const presets = presetsFor(state).map((preset): RankControl => ({ kind: 'preset', name: preset.label }));
	return [...(label ? [{ kind: 'switch', name: line(label) } as const] : []), ...moving, ...presets, table];
}

// ---- Refusals ----

/** Why a press did nothing, as its visible note. */
export function refusalText(state: RankState, refusal: RankRefusal): SpokenLine {
	const setup = setupOf(state);
	if (typeof refusal === 'object') {
		const { axis, direction } = refusal.edge;
		return line(nameOf(setup, state.mover), ` can't go further ${DIRECTION_WORDS[axis][direction]}: the board ends at `, exactLine(fraction(direction * VIEW_LIMIT, 1)), '.');
	}
	switch (refusal) {
		case 'no-pick':
			return line(WORDS[setup.id].noPick);
		case 'off-board':
			return line('Moving back by the average would push an arrow off the board.');
		case 'no-direction':
			return line(`${VIEW_LABELS.unit} needs q to have a direction.`);
	}
}

/** Why Check would be refused now, or null. */
export const checkRefusal = (state: RankState): string | null => (!state.checked && state.picks.includes(null) ? refusalText(state, 'no-pick').spoken : null);

// ---- Table view ----

const TABLE_WORDS = {
	arrows: {
		caption: 'Each stored arrow compared with q',
		covered: ['Arrow', 'Coordinates'],
		body: 'It has a row for each stored arrow, with its coordinates',
		more: ", length, dot product with q, cosine similarity and distance to q's tip",
		columns: { dot: { visible: `q${NO_BREAK_SPACE}·${NO_BREAK_SPACE}x`, spoken: 'q dot x' }, cosine: 'Cosine', distance: 'Distance to q' },
	},
	animals: {
		caption: 'Each animal compared with cat',
		covered: ['Animal', 'Vector'],
		body: 'It has a row for each animal, with its vector',
		more: ', length, cosine with cat and distance from cat',
		columns: { dot: { visible: `cat${NO_BREAK_SPACE}·${NO_BREAK_SPACE}x`, spoken: 'cat dot x' }, cosine: 'Cosine with cat', distance: 'Distance from cat' },
	},
} as const;

const tableWords = (setup: RankSetup) => TABLE_WORDS[comparesAnimals(setup) ? 'animals' : 'arrows'];

function scoreCell(measure: Measure, q: ExactVec, x: ExactVec): SpokenLine {
	switch (measure) {
		case 'dot':
			return exactLine(dotOf(q, x));
		case 'distance':
			return sizeLine(distanceOf(q, x));
		case 'cosine': {
			const cosine = cosineOf(q, x);
			return cosine ? numberLine(cosine) : line('none');
		}
	}
}

/** A table's text with no-break spaces inside a pair and after "≈", so a narrow cell never breaks inside a number (decision 0037). */
const cellLine = ({ visible, spoken }: SpokenLine): SpokenLine => ({ visible: visible.replace(/(?<=[≈,]) /g, NO_BREAK_SPACE), spoken });

/** One row per stored arrow, as drawn. Before Check only the coordinates, so the table can't answer a question. */
function tableRows(state: RankState): readonly (readonly SpokenLine[])[] {
	const setup = setupOf(state);
	const [query, ...stored] = drawnArrows(state);
	return stored.map((x, at) => {
		const start = [nameOf(setup, at + 1), pairLine(x)];
		return state.checked ? [...start, sizeLine(lengthOf(x)), ...setup.readout.map((measure) => scoreCell(measure, query, x))] : start;
	});
}

export function tableFor(state: RankState): ValueTableData {
	const setup = setupOf(state);
	const { caption, covered, columns } = tableWords(setup);
	const headers = state.checked ? [...covered, 'Length', ...setup.readout.map((measure) => columns[measure])] : covered;
	return { caption, headers, rows: tableRows(state).map((row) => row.map(cellLine)), fit: true };
}

/** What the table holds, said when Table view opens. */
export function tableBody(state: RankState): SpokenLine {
	const words = tableWords(setupOf(state));
	const hasRounded = tableRows(state).some((row) => row.some((cell) => cell.visible.includes('≈')));
	return line(words.body, state.checked ? words.more : '', '.', hasRounded ? ROUNDED_VALUES_NOTE : '');
}

// ---- Announcements ----

const EDGE_WORDS: Readonly<Record<Axis, Readonly<Record<Direction, string>>>> = { x: { 1: 'right', [-1]: 'left' }, y: { 1: 'top', [-1]: 'bottom' } };

/** "x 2 is at the right edge of the board." or "… the top-right corner …", or null away from the edges. */
function edgeSentence(name: ArrowName, [x, y]: Vec2): SpokenLine | null {
	const wordAt = (axis: Axis, entry: number) => (Math.abs(entry) === VIEW_LIMIT ? EDGE_WORDS[axis][entry > 0 ? 1 : -1] : null);
	const [side, end] = [wordAt('x', x), wordAt('y', y)];
	if (!side && !end) return null;
	return line(name, ` is at the ${side && end ? `${end}-${side} corner` : `${side ?? end} edge`} of the board.`);
}

/** "x 3 and q both end at 4, 0.", when the arrow that moved ends where others do. */
function sharedTipSentence(state: RankState, moved: number): SpokenLine | null {
	const setup = setupOf(state);
	const others = [...storedIndices(setup), QUERY].filter((index) => index !== moved && equals(state.arrows[index], state.arrows[moved]));
	if (others.length === 0) return null;
	const names = named([moved, ...others].map((index) => nameOf(setup, index)));
	return line(names, ` ${others.length === 1 ? 'both' : 'all'} end at `, pairLine(drawnArrows(state)[moved]), '.');
}

/** Where the moved arrow is and what it scores: results only, since the readout below holds the working. */
function movedSentence(setup: RankSetup, arrows: readonly ExactVec[], moved: number): SpokenLine {
	const [query] = arrows;
	const v = arrows[moved];
	const start = line(nameOf(setup, moved), ' at ', pairLine(v));
	if (moved === QUERY) {
		if (isZeroVec(v)) return line(start, `, the zero vector, so no ${othersOf(setup)} has a cosine similarity with it.`);
		return line(start, ', length ', numberLine(lengthOf(v).value), '.');
	}
	const where = isZeroVec(v) ? line(start, ', the zero vector, so no cosine similarity') : start;
	const cosine = cosineOf(query, v);
	const distance = numberLine(distanceOf(query, v).value);
	if (comparesAnimals(setup)) return line(where, ...(cosine ? ['. Cosine with cat ', numberLine(cosine), ', distance '] : ['. Distance from cat ']), distance, '.');
	return line(where, '. Dot product ', exactLine(dotOf(query, v)), ...(cosine ? [', cosine ', numberLine(cosine)] : []), ', distance ', distance, '.');
}

function movedAnnouncement(state: RankState, moved: number): string {
	const setup = setupOf(state);
	const arrows = drawnArrows(state);
	return spokenSentences(movedSentence(setup, arrows, moved), placesLine(setup, arrows), sharedTipSentence(state, moved), edgeSentence(nameOf(setup, moved), state.arrows[moved]));
}

/** Who comes first now, or why nobody does. */
function placesOrReason(state: RankState): SpokenLine {
	const setup = setupOf(state);
	const arrows = drawnArrows(state);
	return placesLine(setup, arrows) ?? queryLine(setup, arrows[QUERY]);
}

function viewAnnouncement(state: RankState): string {
	if (state.refusal) return refusalText(state, state.refusal).spoken;
	if (state.view === 'unit') return spokenSentences(...readoutLines(state));
	const opening = state.view === 'center' ? movedBackLine(state) : line(setupOf(state).view === 'unit' ? 'Showing the arrows.' : 'Showing the moved arrows.');
	return spokenSentences(opening, placesOrReason(state));
}

/** What the live region says once an interaction ends, or null when it has nothing to add. */
export function announcementFor(state: RankState, action: RankAction): string | null {
	const setup = setupOf(state);
	switch (action.type) {
		case 'pick':
			return state.checked ? null : `${setup.rows[action.row].legend}: your pick is ${nameOf(setup, action.index).spoken}.`;
		case 'check':
			// An accepted Check moves focus to the verdict, which is read there (decision 0019).
			return checkRefusal(state);
		case 'move':
			return canMove(state) ? movedAnnouncement(state, action.index) : null;
		case 'step':
			if (!canMove(state)) return null;
			return state.refusal ? refusalText(state, state.refusal).spoken : movedAnnouncement(state, state.mover);
		case 'mover':
			return canMove(state) ? `Moving ${moverName(state)}.` : null;
		case 'preset': {
			const pressed = presetsFor(state).find(({ id }) => id === action.id);
			if (!pressed) return null;
			const results = state.view === 'unit' ? readoutLines(state) : [placesOrReason(state), presetLesson(state)];
			return spokenSentences(line(pressed.label, '.'), ...results);
		}
		case 'view':
			return viewSwitchLabel(state) ? viewAnnouncement(state) : null;
		case 'table':
			return tableFoldAnnouncement(action.open, tableBody(state).spoken);
		case 'reset':
			return `Board reset. ${statusLine(state).spoken}`;
	}
}
