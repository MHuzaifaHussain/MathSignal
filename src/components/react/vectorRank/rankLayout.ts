// Where VectorRank writes its arrows' names, at the plane's measured size. Names sit at the tips, because the stored
// arrows often share a line with the query or with each other, where a name beside a shaft would fit two arrows. Each
// tries 24 places around its tip, outward first, on each of four rings, and labelLayout.ts' search picks among them. An axis
// number under a name gives way: every coordinate is also in the status line, the readouts or the table. These spots
// belong to this board alone; the published vector setups keep theirs. Pure. Design and reasoning: decision 0030.
import { VIEW_LIMIT, add, dot, equals, isZero, labelHalfSize, labelReach, lengthSquared, numberText, scale, type Vec2 } from '../vectorBoard/model.ts';
import {
	ARROW_WEIGHT,
	OCHRE_WEIGHT,
	arrowObstacles,
	axisNumberBoxes,
	boxesOverlap,
	fittedBox,
	handleObstacle,
	layoutAmong,
	lineObstacle,
	segmentToBox,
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
/** Two places this close to equally far from outward are a tie, so the order never hangs on a float's last digit. */
const DIRECTION_TIE = 1e-9;

/**
 * The places on a ring, as steps from the tip to the name's center. The ring is the edge of a box, `halfWidth` and
 * `halfHeight` from the tip, because a name is a box too: from anywhere on it the whole name keeps its gap. The places
 * are evenly spaced along the edge, counterclockwise from the middle of its right side.
 */
function ringSteps([halfWidth, halfHeight]: Vec2): readonly Vec2[] {
	const sides: readonly { from: Vec2; toward: Vec2; size: number }[] = [
		{ from: [halfWidth, -halfHeight], toward: [0, 1], size: 2 * halfHeight },
		{ from: [halfWidth, halfHeight], toward: [-1, 0], size: 2 * halfWidth },
		{ from: [-halfWidth, halfHeight], toward: [0, -1], size: 2 * halfHeight },
		{ from: [-halfWidth, -halfHeight], toward: [1, 0], size: 2 * halfWidth },
	];
	const around = 4 * (halfWidth + halfHeight);
	return Array.from({ length: PLACES_PER_RING }, (_, place) => {
		let along = (halfHeight + (place * around) / PLACES_PER_RING) % around;
		for (const { from, toward, size } of sides) {
			if (along <= size) return add(from, scale(along, toward));
			along -= size;
		}
		return sides[0].from;
	});
}

const unit = (v: Vec2): Vec2 => scale(1 / Math.sqrt(lengthSquared(v)), v);

/** The places a name may take: ring by ring, and on each ring the arrow's own way first (straight up for a zero vector). */
function tipSpots({ text, tip }: TipLabel, planeSize: number): LabelSpot[] {
	const [halfWidth, halfHeight] = labelHalfSize(text, planeSize);
	const outward = isZero(tip) ? UP : unit(tip);
	return RING_GAPS_PX.flatMap((gapPx) => {
		const gap = gapPx * unitsPerPixel(planeSize);
		const outwardFirst = [...ringSteps([halfWidth + gap, halfHeight + gap])].sort((one, two) => {
			const nearer = dot(unit(two), outward) - dot(unit(one), outward);
			return Math.abs(nearer) < DIRECTION_TIE ? 0 : nearer;
		});
		return outwardFirst.map((step) => ({ at: add(tip, step), away: null }));
	});
}

/** How much nearer another arrow's tip may be than a name's own, in pixels, before the name reads as that arrow's. */
const RIVAL_LEAD_PX = 4;

/** The places that don't read as another arrow's name, measured where the name lands once it is kept inside the plane. */
function ownSpots(label: TipLabel, labels: readonly TipLabel[], planeSize: number, leadPx: number): LabelSpot[] {
	const rivals = labels.filter(({ tip }) => !equals(tip, label.tip));
	const [halfWidth, halfHeight] = labelHalfSize(label.text, planeSize);
	const reach = labelReach(planeSize);
	const inside = (value: number, half: number) => Math.min(Math.max(value, half - reach), reach - half);
	const lead = leadPx * unitsPerPixel(planeSize);
	const spots = tipSpots(label, planeSize);
	const own = spots.filter(({ at }) => {
		const box = fittedBox({ at: [inside(at[0], halfWidth), inside(at[1], halfHeight)], attach: 'center' }, label.text, planeSize);
		return rivals.every(({ tip }) => segmentToBox(tip, tip, box) + lead >= segmentToBox(label.tip, label.tip, box));
	});
	return own.length > 0 ? own : spots;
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

/** True when two names share a spot, so neither can be read. */
function namesCollide(names: readonly PlacedLabel[], planeSize: number): boolean {
	const boxes = names.map((name) => fittedBox(name, name.text, planeSize));
	return boxes.some((box, at) => boxes.slice(at + 1).some((other) => boxesOverlap(box, other)));
}

export interface RankLayout {
	/** One name per arrow, in the arrows' order, always inside the plane and never on another name. */
	labels: readonly PlacedLabel[];
	/** True when no layout was found that also keeps every name clear of all that is drawn, spaced, and nearest its tip. */
	crowded: boolean;
}

export function rankLayout(state: RankState, planeSize: number): RankLayout {
	const labels = planeLabels(state);
	const obstacles = rankObstacles(state, labels, planeSize);
	const tips = labels.map(({ index, tip }) => ({ id: arrowId(index), from: tip, to: tip }));
	const indices = labels.map(({ index }) => index);
	const shafts = indices.map(arrowId);
	const everything = obstacles.map(({ id }) => id);
	/** A layout where the names of the `relaxed` arrows may also lie over `cover`. A name may lie over its own arrow, its head included unless `offOwnHead`. */
	const layoutWith = (relaxed: readonly number[], cover: readonly string[], leadPx: number, offOwnHead = false) => {
		const requests = labels.map((label): LabelRequest => {
			// Its own arrow, and the one ring that several zero vectors share.
			const own = labels.filter(({ index, tip }) => index === label.index || (isZero(tip) && isZero(label.tip))).flatMap(({ index }) => (offOwnHead ? [arrowId(index)] : [arrowId(index), headId(index)]));
			return { id: arrowId(label.index), text: label.text, names: [label.tip, label.tip], spots: ownSpots(label, labels, planeSize, leadPx), mayCover: relaxed.includes(label.index) ? [...own, ...cover] : own };
		});
		return layoutAmong({ requests, obstacles, arrows: tips, planeSize, numbersCount: false });
	};
	// Nearest its own tip and off its own arrowhead where there is room for both, then over the head, then with another
	// tip a little nearer.
	const clearest = layoutWith([], [], 0, true);
	if (!clearest.crowded) return clearest;
	const nearestOwn = layoutWith([], [], 0);
	if (!nearestOwn.crowded) return nearestOwn;
	const first = layoutWith([], [], RIVAL_LEAD_PX);
	if (!first.crowded) return first;
	// One name gives in, or all of them: over another arrow's line first, where it can still be read. Names are packed here,
	// so none may be even a little nearer another arrow's tip.
	const givingIn = [...indices.map((index) => [index]), indices];
	for (const relaxed of givingIn) {
		const { labels: names, crowded } = layoutWith(relaxed, shafts, 0);
		if (!crowded) return { labels: names, crowded: true };
	}
	for (const layout of [nearestOwn, first]) {
		if (!namesCollide(layout.labels, planeSize)) return { labels: layout.labels, crowded: true };
	}
	for (const relaxed of givingIn) {
		const { labels: names } = layoutWith(relaxed, everything, 0);
		if (!namesCollide(names, planeSize)) return { labels: names, crowded: true };
	}
	return first;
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
