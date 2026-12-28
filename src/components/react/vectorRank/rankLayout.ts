// Where VectorRank writes its arrows' names, at the plane's measured size. Names sit at the tips, because the stored
// arrows often share a line with the query or with each other, where a name beside a shaft would fit two arrows. Each
// tries 24 places around its tip, outward first, on each of four rings, and labelLayout.ts' search picks among them. A name
// never stands at another tip or beyond another arrow, where it reads as that arrow's: it lies over a line instead
// (decision 0037). An axis number under a name gives way: every coordinate is also in the status line, the readouts or the
// table. These spots belong to this board alone. Pure. Design and reasoning: decision 0030.
import { VIEW_LIMIT, add, cross, dot, equals, isZero, labelHalfSize, labelReach, lengthSquared, numberText, scale, subtract, type Vec2 } from '../vectorBoard/model.ts';
import {
	ARROW_WEIGHT,
	OCHRE_WEIGHT,
	arrowObstacles,
	axisNumberBoxes,
	boxesOverlap,
	fittedBox,
	handleObstacle,
	labelsCollide,
	layoutAmong,
	lineObstacle,
	obstacleHitsBox,
	segmentToBox,
	tidyLayout,
	unitsPerPixel,
	type LabelRequest,
	type LabelSpot,
	type Obstacle,
	type PlacedLabel,
} from '../vectorBoard/labelLayout.ts';
import type { Axis } from '../vectorBoard/state.ts';
import { UNIT_LENGTH, handlesFor, ochreOf, planeLabels, type TipLabel } from './rankDescribe.ts';
import type { RankState } from './rankState.ts';

const ORIGIN: Vec2 = [0, 0];
const UP: Vec2 = [0, 1];

/** Air between a tip and its name, in pixels, nearest first: 10 is the 8 px handle dot and 2 px more. */
const RING_GAPS_PX = [10, 14, 20, 26] as const;
/** Places tried on each ring, 24 directions around the tip. */
const PLACES_PER_RING = 24;
/** How many places on each ring, and the rings' gaps in pixels. */
interface PlaceSet {
	perRing: number;
	gapsPx: readonly number[];
}
const USUAL_PLACES: PlaceSet = { perRing: PLACES_PER_RING, gapsPx: RING_GAPS_PX };
/** Closer together and a little farther out, for a plane where the usual places leave some name on a line. */
const MORE_PLACES: PlaceSet = { perRing: 2 * PLACES_PER_RING, gapsPx: [10, 12, 14, 17, 20, 23, 26, 32, 40] };
/** Two places this close to equally far from outward are a tie, so the order never hangs on a float's last digit. */
const DIRECTION_TIE = 1e-9;

/**
 * The places on a ring, as steps from the tip to the name's center. The ring is the edge of a box, `halfWidth` and
 * `halfHeight` from the tip, because a name is a box too: from anywhere on it the whole name keeps its gap. The places
 * are evenly spaced along the edge, counterclockwise from the middle of its right side.
 */
function ringSteps([halfWidth, halfHeight]: Vec2, perRing: number): readonly Vec2[] {
	const sides: readonly { from: Vec2; toward: Vec2; size: number }[] = [
		{ from: [halfWidth, -halfHeight], toward: [0, 1], size: 2 * halfHeight },
		{ from: [halfWidth, halfHeight], toward: [-1, 0], size: 2 * halfWidth },
		{ from: [-halfWidth, halfHeight], toward: [0, -1], size: 2 * halfHeight },
		{ from: [-halfWidth, -halfHeight], toward: [1, 0], size: 2 * halfWidth },
	];
	const around = 4 * (halfWidth + halfHeight);
	return Array.from({ length: perRing }, (_, place) => {
		let along = (halfHeight + (place * around) / perRing) % around;
		for (const { from, toward, size } of sides) {
			if (along <= size) return add(from, scale(along, toward));
			along -= size;
		}
		return sides[0].from;
	});
}

const unit = (v: Vec2): Vec2 => scale(1 / Math.sqrt(lengthSquared(v)), v);

/** The places a name may take: ring by ring, and on each ring the arrow's own way first (straight up for a zero vector). */
function tipSpots({ text, tip }: TipLabel, planeSize: number, { perRing, gapsPx }: PlaceSet): LabelSpot[] {
	const [halfWidth, halfHeight] = labelHalfSize(text, planeSize);
	const outward = isZero(tip) ? UP : unit(tip);
	return gapsPx.flatMap((gapPx) => {
		const gap = gapPx * unitsPerPixel(planeSize);
		const outwardFirst = [...ringSteps([halfWidth + gap, halfHeight + gap], perRing)].sort((one, two) => {
			const nearer = dot(unit(two), outward) - dot(unit(one), outward);
			return Math.abs(nearer) < DIRECTION_TIE ? 0 : nearer;
		});
		return outwardFirst.map((step) => ({ at: add(tip, step), away: null }));
	});
}

/** How much nearer another arrow's tip may be than a name's own, in pixels, before the name reads as that arrow's. */
const RIVAL_LEAD_PX = 4;

/** Products this close to 0 are a touch, so a float's last digit never makes a crossing. */
const CROSSING_TIE = 1e-9;

/** True when the lines from `a` to `b` and from the origin to `tip` cross. Lines that only touch don't. */
function crossesArrow(a: Vec2, b: Vec2, tip: Vec2): boolean {
	const between = cross(tip, a) * cross(tip, b);
	const along = cross(subtract(b, a), subtract(ORIGIN, a)) * cross(subtract(b, a), subtract(tip, a));
	return between < -CROSSING_TIE && along < -CROSSING_TIE;
}

/** An arrow that a name could be taken for, by its tip. With `keepsSide`, no name may stand beyond its line either. */
interface Rival {
	tip: Vec2;
	keepsSide: boolean;
}

/**
 * The places that don't read as another arrow's name, measured where the name lands once it is kept inside the plane: no
 * other tip is nearer, and no other arrow runs between the tip and its name.
 */
function ownSpots(label: TipLabel, rivals: readonly Rival[], planeSize: number, leadPx: number, places: PlaceSet): LabelSpot[] {
	const [halfWidth, halfHeight] = labelHalfSize(label.text, planeSize);
	const reach = labelReach(planeSize);
	const inside = (value: number, half: number) => Math.min(Math.max(value, half - reach), reach - half);
	const lead = leadPx * unitsPerPixel(planeSize);
	return tipSpots(label, planeSize, places).filter(({ at }) => {
		const middle: Vec2 = [inside(at[0], halfWidth), inside(at[1], halfHeight)];
		const box = fittedBox({ at: middle, attach: 'center' }, label.text, planeSize);
		const ownDistance = segmentToBox(label.tip, label.tip, box);
		return rivals.every(({ tip, keepsSide }) => {
			if (equals(tip, label.tip)) return true;
			if (keepsSide && crossesArrow(label.tip, middle, tip)) return false;
			return segmentToBox(tip, tip, box) + lead >= ownDistance;
		});
	});
}

const arrowId = (index: number): string => `arrow ${index}`;
const headId = (index: number): string => `head ${index}`;

/** An arrow's obstacles, its head under an id of its own: a name over a thin line can be read, one over a head can't. */
const arrowParts = ({ index, tip }: TipLabel, planeSize: number): readonly Obstacle[] =>
	arrowObstacles(arrowId(index), ORIGIN, tip, ARROW_WEIGHT, planeSize).map((part, at) => (at === 0 ? part : { ...part, id: headId(index) }));

/** Enough straight pieces for a circle that none strays a tenth of a pixel from it. */
const CIRCLE_PIECES = 72;

function circleObstacles(radius: number, planeSize: number): readonly Obstacle[] {
	const at = (piece: number): Vec2 => scale(radius, [Math.cos((2 * Math.PI * piece) / CIRCLE_PIECES), Math.sin((2 * Math.PI * piece) / CIRCLE_PIECES)]);
	return Array.from({ length: CIRCLE_PIECES }, (_, piece) => lineObstacle('circle', at(piece), at(piece + 1), OCHRE_WEIGHT, planeSize)).flat();
}

/** Everything a name must not cover: each arrow or its ring, the handles, and the ochre segment, average or circle. */
function rankObstacles(state: RankState, labels: readonly TipLabel[], planeSize: number): readonly Obstacle[] {
	const ochre = ochreOf(state);
	return [
		...labels.flatMap((label) => arrowParts(label, planeSize)),
		...handlesFor(state).map(({ index }) => handleObstacle(String(index), labels[index].tip, planeSize)),
		...(ochre?.kind === 'segment' ? lineObstacle('segment', ochre.from, ochre.to, OCHRE_WEIGHT, planeSize) : []),
		...(ochre?.kind === 'average' ? arrowObstacles('average', ORIGIN, ochre.tip, OCHRE_WEIGHT, planeSize) : []),
		...(ochre?.kind === 'circle' ? circleObstacles(ochre.radius, planeSize) : []),
	];
}

export interface RankLayout {
	/** One name per arrow, in the arrows' order, always inside the plane and never on another name. */
	labels: readonly PlacedLabel[];
	/** True when no layout was found that also keeps every name clear of all that is drawn, spaced, and nearest its tip. */
	crowded: boolean;
}

/**
 * What a layout asks for. The average's arrow is the one without a name, so a name at its tip would be taken for it:
 * `average` says whether names also keep to their own side of its line, only keep off its tip, or pay it no heed.
 */
interface LayoutRules {
	average: 'side' | 'tip' | 'none';
	/** Which part of its own arrow a name keeps off. */
	offOwn?: 'arrow' | 'head';
	/** How much nearer another tip may be, in pixels. */
	leadPx?: number;
	places?: PlaceSet;
	/** The arrows whose names may also lie over `cover`, a list of obstacle ids. */
	relaxed?: readonly number[];
	cover?: readonly string[];
}

/** Every name clear of all that is drawn but its own arrow, the strictest rules first. */
const CLEAR_RULES: readonly LayoutRules[] = [
	{ average: 'side', offOwn: 'head' },
	{ average: 'tip', offOwn: 'head' },
	{ average: 'side' },
	{ average: 'tip' },
	{ average: 'tip', places: MORE_PLACES },
	{ average: 'tip', leadPx: RIVAL_LEAD_PX },
];

/** Where names are packed: over another arrow's line, where a name can still be read, and off its own arrow if it can. */
const PACKED_RULES: readonly LayoutRules[] = [{ average: 'tip', offOwn: 'arrow' }, { average: 'tip' }, { average: 'none' }];

export function rankLayout(state: RankState, planeSize: number): RankLayout {
	const labels = planeLabels(state);
	const obstacles = rankObstacles(state, labels, planeSize);
	const tips = labels.map(({ index, tip }) => ({ id: arrowId(index), from: tip, to: tip }));
	const indices = labels.map(({ index }) => index);
	const ochre = ochreOf(state);
	const averageTip = ochre?.kind === 'average' ? ochre.tip : null;
	const amongFor = ({ average, offOwn, leadPx = 0, places = USUAL_PLACES, relaxed = [], cover = [] }: LayoutRules) => {
		const named = labels.map(({ tip }): Rival => ({ tip, keepsSide: true }));
		const rivals = averageTip && average !== 'none' ? [...named, { tip: averageTip, keepsSide: average === 'side' }] : named;
		const requests = labels.map((label): LabelRequest => {
			// Its own arrow, and the one ring that several zero vectors share.
			const own = labels.filter(({ index, tip }) => index === label.index || (isZero(tip) && isZero(label.tip))).map(({ index }) => index);
			const keptOff = [...(offOwn === 'arrow' ? own.map(arrowId) : []), ...(offOwn ? own.map(headId) : [])];
			const mayCover = [...own.map(arrowId), ...own.map(headId), ...(relaxed.includes(label.index) ? cover : [])].filter((id) => !keptOff.includes(id));
			// On a tiny plane there may be no such place at all. Then the average gives way first.
			const spots = [rivals, named, []].map((others) => () => ownSpots(label, others, planeSize, leadPx, places)).reduce((found, next) => (found.length > 0 ? found : next()), [] as LabelSpot[]);
			return { id: arrowId(label.index), text: label.text, names: [label.tip, label.tip], spots, mayCover };
		});
		return { requests, obstacles, arrows: tips, planeSize, numbersCount: false };
	};
	for (const rules of CLEAR_RULES) {
		// Without an average's arrow, rules that differ from the ones before only in that ask the same again.
		if (!averageTip && rules.average === 'tip' && !rules.leadPx && !rules.places) continue;
		const names = tidyLayout(amongFor(rules));
		if (names) return { labels: names, crowded: false };
	}
	// One name gives in, or all of them.
	const givingIn = [...indices.map((index) => [index]), indices];
	const shafts = indices.map(arrowId);
	for (const rules of PACKED_RULES) {
		if (!averageTip && rules.average === 'none') continue;
		const packedWith = (relaxed: readonly number[]) => tidyLayout(amongFor({ ...rules, relaxed, cover: shafts }));
		// Where even all of them giving in finds no layout, no single one can: a drag must not wait for five more searches.
		const allGiveIn = packedWith(indices);
		if (!allGiveIn) continue;
		for (const index of indices) {
			const names = packedWith([index]);
			if (names) return { labels: names, crowded: true };
		}
		return { labels: allGiveIn, crowded: true };
	}
	// Then whatever covers least, as long as no name lies on another; at the very last, at whichever tip.
	const everything = obstacles.map(({ id }) => id);
	const leastBad: readonly LayoutRules[] = [
		{ average: 'tip' },
		{ average: 'none' },
		...givingIn.map((relaxed): LayoutRules => ({ average: 'none', relaxed, cover: everything })),
	];
	for (const rules of leastBad) {
		const { labels: names } = layoutAmong(amongFor(rules));
		if (!labelsCollide(names, planeSize)) return { labels: names, crowded: true };
	}
	return { labels: layoutAmong(amongFor({ average: 'none', leadPx: planeSize, relaxed: indices, cover: everything })).labels, crowded: true };
}

export const rankLabels = (state: RankState, planeSize: number): readonly PlacedLabel[] => rankLayout(state, planeSize).labels;
export const isCrowded = (state: RankState, planeSize: number): boolean => rankLayout(state, planeSize).crowded;

export interface AxisNumber {
	axis: Axis;
	n: number;
}

/** The numbers written on the axes, in axisNumberBoxes' order: each value on the x-axis, then on the y-axis. */
const AXIS_NUMBERS: readonly AxisNumber[] = Array.from({ length: 2 * VIEW_LIMIT + 1 }, (_, at) => at - VIEW_LIMIT)
	.filter((n) => n !== 0)
	.flatMap((n): AxisNumber[] => [{ axis: 'x', n }, { axis: 'y', n }]);

/** What an axis prints at `n`. In the length-1 view the circle's radius is the unit, so only it is numbered: 1 and −1. */
export function axisNumberText(state: RankState, n: number): string {
	if (state.view !== 'unit') return numberText(n);
	return Math.abs(n) === UNIT_LENGTH ? numberText(n / UNIT_LENGTH) : '';
}

/** The axis numbers these names cover, which the plane leaves out. */
export function numbersUnder(labels: readonly PlacedLabel[], planeSize: number): readonly AxisNumber[] {
	const names = labels.map((label) => fittedBox(label, label.text, planeSize));
	const numbers = axisNumberBoxes(planeSize);
	return AXIS_NUMBERS.filter((_, at) => names.some((box) => boxesOverlap(box, numbers[at])));
}

/**
 * The stroke of a minus sign in an axis number as drawn, in px: how far into the number's box it starts, and its length.
 * Marks count with 2 px of air (labelLayout.ts), so it has no height here: a stroke that is only touched stays readable.
 */
const MINUS_INSET_PX = 3;
const MINUS_LENGTH_PX = 7.4;
/** How far under the x-axis, and under its own value beside the y-axis, a number's digits have their middle, in px. */
const X_NUMBER_MIDDLE_PX = 14;
const Y_NUMBER_MIDDLE_PX = 1;

/**
 * The negative numbers whose minus lies under an arrow, its head or a handle, which the plane leaves out: "−2" without
 * its minus reads as 2 (decision 0037). A line across the digits alone leaves them readable.
 */
export function numbersMissingMinus(state: RankState, planeSize: number): readonly AxisNumber[] {
	const pixel = unitsPerPixel(planeSize);
	const drawn = rankObstacles(state, planeLabels(state), planeSize);
	const boxes = axisNumberBoxes(planeSize);
	return AXIS_NUMBERS.filter(({ axis, n }, at) => {
		if (n > 0) return false;
		const middle = axis === 'x' ? -X_NUMBER_MIDDLE_PX * pixel : n - Y_NUMBER_MIDDLE_PX * pixel;
		const { left } = boxes[at];
		const start = left + MINUS_INSET_PX * pixel;
		const minus = { left: start, right: start + MINUS_LENGTH_PX * pixel, bottom: middle, top: middle };
		return drawn.some((mark) => obstacleHitsBox(mark, minus));
	});
}

/** How far out a y-axis number moves in the length-1 view, in pixels: half a digit's height, half the circle's line and some air. */
const OUTSIDE_CIRCLE_PX = 11;

/**
 * The length-1 view's numbers, as labels over the circle, each on a label's halo; an axis would print them under it. The
 * circle crosses the x-axis numbers upright, where they stay readable at their usual places. At the y-axis it runs level,
 * into the minus of −1, so those two stand just outside it. A number under a name is left out.
 */
export function unitNumbers(state: RankState, names: readonly PlacedLabel[], planeSize: number): readonly PlacedLabel[] {
	if (state.view !== 'unit') return [];
	const taken = names.map((name) => fittedBox(name, name.text, planeSize));
	const boxes = axisNumberBoxes(planeSize);
	return AXIS_NUMBERS.flatMap(({ axis, n }, at): PlacedLabel[] => {
		const text = axisNumberText(state, n);
		if (text === '') return [];
		const outward = axis === 'y' ? Math.sign(n) * OUTSIDE_CIRCLE_PX * unitsPerPixel(planeSize) : 0;
		const { left, right, bottom, top } = boxes[at];
		const box = { left, right, bottom: bottom + outward, top: top + outward };
		if (taken.some((name) => boxesOverlap(name, box))) return [];
		return [{ id: `${axis} ${n}`, text, at: [(left + right) / 2, (box.bottom + box.top) / 2], attach: 'center' }];
	});
}

export const struckNumbers = (state: RankState, planeSize: number): readonly AxisNumber[] => numbersUnder(rankLabels(state, planeSize), planeSize);
