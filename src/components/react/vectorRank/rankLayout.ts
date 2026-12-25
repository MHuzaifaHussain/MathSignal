// Where VectorRank writes its arrows' names, at the plane's measured size. Names sit at the tips, because the stored
// arrows often share a line with the query or with each other, where a name beside a shaft would fit two arrows. Each
// tries 24 places around its tip, outward first, on each of four rings, and labelLayout.ts' search picks among them. An axis
// number under a name gives way: every coordinate is also in the status line, the readouts or the table. These spots
// belong to this board alone; the published vector setups keep theirs. Pure. Design and reasoning: decision 0030.
import { VIEW_LIMIT, add, dot, isZero, labelHalfSize, lengthSquared, scale, type Vec2 } from '../vectorBoard/model.ts';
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
	unitsPerPixel,
	type LabelRequest,
	type LabelSpot,
	type Obstacle,
	type PlacedLabel,
} from '../vectorBoard/labelLayout.ts';
import type { Axis } from '../vectorBoard/state.ts';
import { handlesFor, ochreOf, planeLabels, type TipLabel } from './rankDescribe.ts';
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

const arrowId = (index: number): string => `arrow ${index}`;

/** Everything a name must not cover: each arrow or its ring, the handles, and the ochre segment or average. */
function rankObstacles(state: RankState, labels: readonly TipLabel[], planeSize: number): readonly Obstacle[] {
	const ochre = ochreOf(state);
	return [
		...labels.flatMap(({ index, tip }) => arrowObstacles(arrowId(index), ORIGIN, tip, ARROW_WEIGHT, planeSize)),
		...handlesFor(state).map(({ index }) => handleObstacle(String(index), labels[index].tip, planeSize)),
		...(ochre?.kind === 'segment' ? lineObstacle('segment', ochre.from, ochre.to, OCHRE_WEIGHT, planeSize) : []),
		...(ochre?.kind === 'average' ? arrowObstacles('average', ORIGIN, ochre.tip, OCHRE_WEIGHT, planeSize) : []),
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
	const everything = obstacles.map(({ id }) => id);
	/** A layout where the names of these arrows may cover anything but another name. */
	const layoutWith = (relaxed: readonly number[]) => {
		const requests = labels.map((label): LabelRequest => {
			// Its own shaft, and the one ring that several zero vectors share.
			const own = labels.filter(({ index, tip }) => index === label.index || (isZero(tip) && isZero(label.tip))).map(({ index }) => arrowId(index));
			return { id: arrowId(label.index), text: label.text, names: [label.tip, label.tip], spots: tipSpots(label, planeSize), mayCover: relaxed.includes(label.index) ? everything : own };
		});
		return layoutAmong({ requests, obstacles, arrows: tips, planeSize, numbersCount: false });
	};
	const first = layoutWith([]);
	if (!namesCollide(first.labels, planeSize)) return first;
	// No room for every name. One over a line can still be read, one over another name can't, so one name gives in, or all.
	const indices = labels.map(({ index }) => index);
	for (const relaxed of [...indices.map((index) => [index]), indices]) {
		const { labels: names } = layoutWith(relaxed);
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

/** The axis numbers a name covers, which the plane leaves out. */
export function struckNumbers(state: RankState, planeSize: number): readonly AxisNumber[] {
	const names = rankLabels(state, planeSize).map((label) => fittedBox(label, label.text, planeSize));
	const numbers = axisNumberBoxes(planeSize);
	return AXIS_NUMBERS.filter((_, at) => names.some((box) => boxesOverlap(box, numbers[at])));
}
