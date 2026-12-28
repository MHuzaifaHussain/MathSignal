/**
 * Where the plane's labels are drawn, at the plane's measured size. On span-reach and span-shape the plane carries up
 * to four arrows, the flag, the span line and both axes' numbers, so each label tries a fixed list of spots beside
 * what it names and takes the first whose box (the labelHalfSize estimate, after fitLabel) clears every other label,
 * every arrow, ring and dot, the span line and the axis numbers (decision 0014). Other setups draw planeLabels as
 * fitted, unchanged. Pure geometry: VectorPlane draws the result and check:boards sweeps it.
 */
import {
	VIEW_LIMIT,
	VIEW_PADDING,
	add,
	equals,
	fitLabel,
	fittedLabelSpan,
	isZero,
	labelHalfSize,
	labelAway,
	labelReach,
	lengthSquared,
	numberText,
	scale,
	shadowTip,
	subtract,
	type FittedLabel,
	type Vec2,
} from './model.ts';
import { cartShadow, combinePieces, planeLabels, spanLine, sumDot, type PlaneLabel } from './describe.ts';
import { ballOutline } from './norms.ts';
import { drawnMeasures } from './normsDescribe.ts';
import { handleIds, handlePoint, requireFlag, setupOf, type VectorState } from './state.ts';

/**
 * Stroke widths in pixels at the base size (VectorPlane multiplies them by the board scale, decision 0025). The one
 * ochre element is heavier, so it stands out by weight as well as hue.
 */
export const ARROW_WEIGHT = 2.5;
export const OCHRE_WEIGHT = 3;
/** a and b on span-reach: the muted references the scaled arrows are copied from. */
export const MUTED_WEIGHT = 1.5;
/** The span line on span-reach, muted and dotted. On span-shape it is the ochre element, at OCHRE_WEIGHT. */
export const SPAN_LINE_WEIGHT = 2;
/** A zero vector's ring, and the outline of the small filled dots (the sum dot, a shape's corner dots). */
export const ZERO_RING_WEIGHT = 2;
export const DOT_OUTLINE_WEIGHT = 1;
/** Ring radii in grid units: a zero vector, the add guess, and the flag and origin ring (the guess ring's size). */
export const ZERO_RING_RADIUS = 0.2;
export const GUESS_RING_RADIUS = 0.32;
export const TARGET_RING_RADIUS = GUESS_RING_RADIUS;
/** The small ink dot at c a + d b, which marks the sum even when d b is cut at the edge. */
export const SUM_DOT_RADIUS = 0.12;

/** Mafs' arrowhead is an 8 by 8 marker in stroke widths, so it grows with the arrow's weight. */
const ARROWHEAD_LENGTH_STROKES = 8;
const ARROWHEAD_HALF_WIDTH_STROKES = 4;
/**
 * The most of its arrow a head may take. A head is sized by the line's weight alone, so on a small plane a short arrow
 * would be all head and point nowhere. Just over half, so that on a full-size plane every arrow a page opens with, walks
 * through or steps to in the captures keeps Mafs' own head (decision 0037).
 */
const ARROWHEAD_MAX_SHARE = 0.55;
/** A shortened head stays at least this wide on each side, in strokes, or it would melt into its own line. */
const ARROWHEAD_MIN_HALF_WIDTH_STROKES = 2.5;
/** Mafs' handle dot radius, in pixels, plus room for its hover ring. */
const HANDLE_RADIUS_PX = 8;
/**
 * The axis numbers' boxes as measured in the browser (2026-11-26): Mafs' axis text takes the board's 18px font, each
 * character about 11.4px wide and the box 24px tall. An x-axis number's box starts 1.4px below the axis, a y-axis
 * number's 5px right of it, each centered on its number.
 */
const AXIS_NUMBER_CHAR_PX = 11.4;
const AXIS_NUMBER_HEIGHT_PX = 24;
const X_NUMBER_DROP_PX = 1.4;
const Y_NUMBER_INSET_PX = 5;
/** Air kept around each axis number, in pixels. */
const NUMBER_AIR_PX = 1;
/** Air kept between a label's box and a line, beyond the line's half width, in pixels. */
const LINE_CLEARANCE_PX = 2;
/** Roomier gaps tried after the tight one, in grid units. */
const LOOSE_GAPS = [0.35, 0.7] as const;
/** Where along an arrow a label may sit, as a share of its length: the middle first. */
const ARROW_SPOTS = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9] as const;
/** Where along the span line its label may sit, as a share of one half: 0.8 first, as planeLabels puts it. */
const SPAN_SPOTS = [0.8, 0.6, 0.4, 0.9] as const;
/** Directions tried around a ring (a zero vector or the flag): up, down, left, right, then the diagonals. */
const RING_DIRECTIONS: readonly Vec2[] = [
	[0, 1],
	[0, -1],
	[-1, 0],
	[1, 0],
	[-1, 1],
	[1, 1],
	[-1, -1],
	[1, -1],
];

/** An axis-aligned box in grid units. */
export interface LabelBox {
	left: number;
	right: number;
	bottom: number;
	top: number;
}

/** Something drawn on the plane that a label must not cover: a convex outline, or a disk. */
export type Obstacle = { id: string; kind: 'polygon'; points: readonly Vec2[]; bounds: LabelBox; normals: readonly Vec2[] } | { id: string; kind: 'disk'; center: Vec2; radius: number };

/** A convex outline with its bounding box and edge normals worked out once, for the separating-axis test. */
function polygon(id: string, points: readonly Vec2[]): Obstacle {
	const xs = points.map((point) => point[0]);
	const ys = points.map((point) => point[1]);
	const normals = points.map((point, index): Vec2 => {
		const edge = subtract(points[(index + 1) % points.length], point);
		return [-edge[1], edge[0]];
	});
	return { id, kind: 'polygon', points, bounds: { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) }, normals };
}

/** A label as VectorPlane draws it. */
export interface PlacedLabel extends FittedLabel {
	id: string;
	text: string;
}

const ORIGIN: Vec2 = [0, 0];
const length = (v: Vec2) => Math.sqrt(lengthSquared(v));

/** Grid units per pixel on a square plane `planeSize` pixels wide. */
export const unitsPerPixel = (planeSize: number) => (2 * (VIEW_LIMIT + VIEW_PADDING)) / planeSize;

/** The box a fitted label covers, in grid units. */
export function fittedBox(label: FittedLabel, text: string, planeSize: number): LabelBox {
	const [left, right] = fittedLabelSpan(label, text, planeSize);
	const [, halfHeight] = labelHalfSize(text, planeSize);
	return { left, right, bottom: label.at[1] - halfHeight, top: label.at[1] + halfHeight };
}

const boxCorners = (box: LabelBox): Vec2[] => [
	[box.left, box.bottom],
	[box.right, box.bottom],
	[box.right, box.top],
	[box.left, box.top],
];

export const boxesOverlap = (one: LabelBox, two: LabelBox): boolean => one.left < two.right && two.left < one.right && one.bottom < two.top && two.bottom < one.top;

/** The lowest and highest of `points` projected on `axis`. */
function projectionRange(points: readonly Vec2[], axis: Vec2): Vec2 {
	let low = Infinity;
	let high = -Infinity;
	for (const point of points) {
		const value = axis[0] * point[0] + axis[1] * point[1];
		if (value < low) low = value;
		if (value > high) high = value;
	}
	return [low, high];
}

/** Separating-axis test: a convex outline and a box overlap unless some axis (the box's or an edge normal) parts them. */
function polygonHitsBox(obstacle: Extract<Obstacle, { kind: 'polygon' }>, box: LabelBox): boolean {
	if (!boxesOverlap(obstacle.bounds, box)) return false;
	const corners = boxCorners(box);
	for (const normal of obstacle.normals) {
		const [ownLow, ownHigh] = projectionRange(obstacle.points, normal);
		const [otherLow, otherHigh] = projectionRange(corners, normal);
		if (ownHigh <= otherLow || otherHigh <= ownLow) return false;
	}
	return true;
}

function diskHitsBox(center: Vec2, radius: number, box: LabelBox): boolean {
	const nearest: Vec2 = [Math.min(Math.max(center[0], box.left), box.right), Math.min(Math.max(center[1], box.bottom), box.top)];
	return lengthSquared(subtract(center, nearest)) < radius * radius;
}

export const obstacleHitsBox = (obstacle: Obstacle, box: LabelBox): boolean =>
	obstacle.kind === 'disk' ? diskHitsBox(obstacle.center, obstacle.radius, box) : polygonHitsBox(obstacle, box);

/** A line `weightPx` wide as a rectangle, grown by the clearance on every side. Nothing for a line of no length. */
export function lineObstacle(id: string, from: Vec2, to: Vec2, weightPx: number, planeSize: number): Obstacle[] {
	const direction = subtract(to, from);
	const size = length(direction);
	if (size === 0) return [];
	const reach = (weightPx / 2 + LINE_CLEARANCE_PX) * unitsPerPixel(planeSize);
	const along = scale(reach / size, direction);
	const across: Vec2 = [-along[1], along[0]];
	const start = subtract(from, along);
	const end = add(to, along);
	return [polygon(id, [add(start, across), add(end, across), subtract(end, across), subtract(start, across)])];
}

/** An arrowhead's size, in strokes of its arrow. */
export interface Arrowhead {
	length: number;
	halfWidth: number;
}

const MAFS_ARROWHEAD: Arrowhead = { length: ARROWHEAD_LENGTH_STROKES, halfWidth: ARROWHEAD_HALF_WIDTH_STROKES };

/** The head of an arrow too short for Mafs' own, or null when that one fits. Both sizes are in base px. */
export function shortenedArrowhead(arrowPx: number, weightPx: number): Arrowhead | null {
	const longest = (ARROWHEAD_MAX_SHARE * arrowPx) / weightPx;
	if (longest >= ARROWHEAD_LENGTH_STROKES) return null;
	const evenly = (ARROWHEAD_HALF_WIDTH_STROKES * longest) / ARROWHEAD_LENGTH_STROKES;
	return { length: longest, halfWidth: Math.max(evenly, ARROWHEAD_MIN_HALF_WIDTH_STROKES) };
}

/**
 * The arrowhead VectorPlane draws at `tip`, as a triangle with the clearance in front. Behind and beside it there is next
 * to none (`clearance` is already in grid units and is scaled again), and that stays: with full air there, "c a" leaves
 * the middle of its own arrow on span-reach and lands beside "a" (decision 0037).
 */
function headObstacle(id: string, from: Vec2, tip: Vec2, weightPx: number, planeSize: number): Obstacle[] {
	const direction = subtract(tip, from);
	const size = length(direction);
	if (size === 0) return [];
	const pixel = unitsPerPixel(planeSize);
	const unit = scale(1 / size, direction);
	const normal: Vec2 = [-unit[1], unit[0]];
	const clearance = LINE_CLEARANCE_PX * pixel;
	const front = add(tip, scale(clearance, unit));
	const head = shortenedArrowhead(size / pixel, weightPx) ?? MAFS_ARROWHEAD;
	const back = subtract(tip, scale((head.length * weightPx + clearance) * pixel, unit));
	const half = (head.halfWidth * weightPx + clearance) * pixel;
	return [polygon(id, [front, add(back, scale(half, normal)), subtract(back, scale(half, normal))])];
}

const disk = (id: string, center: Vec2, radius: number, weightPx: number, planeSize: number): Obstacle => ({
	id,
	kind: 'disk',
	center,
	radius: radius + (weightPx / 2 + LINE_CLEARANCE_PX) * unitsPerPixel(planeSize),
});

/** An arrow from the origin, or the ring a zero vector is drawn as. */
export function arrowObstacles(id: string, tail: Vec2, tip: Vec2, weightPx: number, planeSize: number): Obstacle[] {
	if (isZero(subtract(tip, tail))) return [disk(id, tail, ZERO_RING_RADIUS, ZERO_RING_WEIGHT, planeSize)];
	return [...lineObstacle(id, tail, tip, weightPx, planeSize), ...headObstacle(id, tail, tip, weightPx, planeSize)];
}

/** The dot of the handle on `center`. */
export const handleObstacle = (id: string, center: Vec2, planeSize: number): Obstacle => ({ id: `handle ${id}`, kind: 'disk', center, radius: HANDLE_RADIUS_PX * unitsPerPixel(planeSize) });

/** Every whole number but 0, the ones Mafs writes on each axis. */
const AXIS_NUMBERS = Array.from({ length: 2 * VIEW_LIMIT + 1 }, (_, index) => index - VIEW_LIMIT)
	.filter((n) => n !== 0)
	.map((n) => ({ n, text: numberText(n) }));

/** Each axis number's box: below the x-axis and centered on its x, right of the y-axis and centered on its y. */
export function axisNumberBoxes(planeSize: number): LabelBox[] {
	const pixel = unitsPerPixel(planeSize);
	// Each box grows by a pixel on every side, so a label never sits flush against a number.
	const air = NUMBER_AIR_PX * pixel;
	const height = AXIS_NUMBER_HEIGHT_PX * pixel;
	const top = -X_NUMBER_DROP_PX * pixel;
	const inset = Y_NUMBER_INSET_PX * pixel;
	return AXIS_NUMBERS.flatMap(({ n, text }) => {
		const width = Array.from(text).length * AXIS_NUMBER_CHAR_PX * pixel;
		return [
			{ left: n - width / 2 - air, right: n + width / 2 + air, top: top + air, bottom: top - height - air },
			{ left: inset - air, right: inset + width + air, bottom: n - height / 2 - air, top: n + height / 2 + air },
		];
	});
}

/**
 * The rows the axis numbers take, kept whole end to end, because a label between two numbers reads as one of them:
 * the x-axis numbers' row and the y-axis numbers' column.
 */
export function axisNumberRows(planeSize: number): LabelBox[] {
	const boxes = axisNumberBoxes(planeSize);
	const edge = VIEW_LIMIT + VIEW_PADDING;
	const xRow = boxes.filter((_, index) => index % 2 === 0);
	const yColumn = boxes.filter((_, index) => index % 2 === 1);
	return [
		{ left: -edge, right: edge, top: Math.max(...xRow.map((box) => box.top)), bottom: Math.min(...xRow.map((box) => box.bottom)) },
		{ left: Math.min(...yColumn.map((box) => box.left)), right: Math.max(...yColumn.map((box) => box.right)), bottom: -edge, top: edge },
	];
}

/** Everything span-reach or span-shape draws, as VectorPlane's CombineScene and SpanScene draw it. */
export function planeObstacles(state: VectorState, planeSize: number): Obstacle[] {
	const kind = setupOf(state).kind;
	const obstacles: Obstacle[] = [];
	const line = spanLine(state);
	if (line) obstacles.push(...lineObstacle('span', line[0], line[1], kind === 'combine' ? SPAN_LINE_WEIGHT : OCHRE_WEIGHT, planeSize));
	if (kind === 'combine') {
		obstacles.push(...arrowObstacles('a', ORIGIN, state.a, MUTED_WEIGHT, planeSize), ...arrowObstacles('b', ORIGIN, state.b, MUTED_WEIGHT, planeSize));
		for (const piece of combinePieces(state)) {
			obstacles.push(...lineObstacle(piece.id, piece.from, piece.to, ARROW_WEIGHT, planeSize));
			if (piece.head) obstacles.push(...headObstacle(piece.id, piece.from, piece.to, ARROW_WEIGHT, planeSize));
		}
		const dot = sumDot(state);
		if (dot) obstacles.push(disk('sum', dot, SUM_DOT_RADIUS, DOT_OUTLINE_WEIGHT, planeSize));
		obstacles.push(disk('flag', requireFlag(setupOf(state)).target, TARGET_RING_RADIUS, OCHRE_WEIGHT, planeSize));
	} else {
		if (state.checked && isZero(state.a) && isZero(state.b)) obstacles.push(disk('origin', ORIGIN, TARGET_RING_RADIUS, OCHRE_WEIGHT, planeSize));
		obstacles.push(...arrowObstacles('a', ORIGIN, state.a, ARROW_WEIGHT, planeSize), ...arrowObstacles('b', ORIGIN, state.b, ARROW_WEIGHT, planeSize));
	}
	for (const id of handleIds(state)) if (id === 'a' || id === 'b') obstacles.push(handleObstacle(id, state[id], planeSize));
	return obstacles;
}

/** A place to try for a label's center, and the side of its arrow it sits on (null when it names no side). */
export interface LabelSpot {
	at: Vec2;
	away: Vec2 | null;
	/** Where the label is drawn for this place, when that is already known. */
	fitted?: FittedLabel;
}

/** How far a label's center must sit from a line, along `normal`, for its box to clear the line. */
function clearGap(text: string, normal: Vec2, weightPx: number, planeSize: number): number {
	const [halfWidth, halfHeight] = labelHalfSize(text, planeSize);
	return Math.abs(normal[0]) * halfWidth + Math.abs(normal[1]) * halfHeight + (weightPx / 2 + LINE_CLEARANCE_PX) * unitsPerPixel(planeSize);
}

/** The gaps a label tries, nearest first: just clear of the line, then a little and a lot roomier (grid units). */
const GAP_STEPS = [0, ...LOOSE_GAPS] as const;

/**
 * Spots beside a line from `tail` to `tip`, nearest first. At each gap step: beside the line at each share along it,
 * on the label's own side and then the other, then just past the tip (straight on, or shifted to either side) when
 * `tipDrawn`. A line cut at the board's edge has no tip on the board, so nothing past it names the line.
 */
function lineSpots(text: string, tail: Vec2, tip: Vec2, side: 1 | -1, shares: readonly number[], weightPx: number, planeSize: number, tipDrawn: boolean): LabelSpot[] {
	const sides = ([side, side === 1 ? -1 : 1] as const).map((sideTried) => {
		const away = labelAway(tail, tip, sideTried);
		return { away, gap: clearGap(text, away, weightPx, planeSize) };
	});
	const direction = subtract(tip, tail);
	const onward = scale(1 / length(direction), direction);
	const onwardGap = clearGap(text, onward, weightPx, planeSize);
	const spots: { tier: number; spot: LabelSpot }[] = [];
	GAP_STEPS.forEach((extra, tier) => {
		for (const share of shares) {
			const middle = add(tail, scale(share, direction));
			for (const { away, gap } of sides) spots.push({ tier, spot: { at: add(middle, scale(gap + extra, away)), away } });
		}
		if (!tipDrawn) return;
		const past = add(tip, scale(onwardGap + extra, onward));
		spots.push({ tier, spot: { at: past, away: null } });
		GAP_STEPS.forEach((sideExtra, sideTier) => {
			for (const { away, gap } of sides) spots.push({ tier: Math.max(tier, sideTier), spot: { at: add(past, scale(gap + sideExtra, away)), away: null } });
		});
	});
	return spots.sort((one, two) => one.tier - two.tier).map(({ spot }) => spot);
}

/**
 * A ring has no arrow to sit beside, so its label may also go one step farther out than an arrow's, past the axis
 * numbers' row when the ring is at the origin.
 */
const RING_GAPS = [0, ...LOOSE_GAPS, 1.05] as const;

/**
 * Spots around a ring of `radius` at `center`, nearest first: just clear of it in each direction, then farther out.
 * Moving out goes sideways for a spot left or right of the ring and up or down for every other, so a corner spot keeps
 * its box's near edge at the ring's side.
 */
function ringSpots(text: string, center: Vec2, radius: number, planeSize: number): LabelSpot[] {
	const [halfWidth, halfHeight] = labelHalfSize(text, planeSize);
	const clearance = (OCHRE_WEIGHT / 2 + LINE_CLEARANCE_PX) * unitsPerPixel(planeSize);
	return RING_GAPS.flatMap((extra) =>
		RING_DIRECTIONS.map((direction) => ({
			at: add(center, [
				direction[0] * (radius + halfWidth + clearance + (direction[1] === 0 ? extra : 0)),
				direction[1] * (radius + halfHeight + clearance + extra),
			]),
			away: null,
		})),
	);
}

/** The side of the line from `tail` to `tip` that `away` points to: +1 left, −1 right. */
const sideOf = (tail: Vec2, tip: Vec2, away: Vec2 | null): 1 | -1 => {
	if (!away) return 1;
	const direction = subtract(tip, tail);
	return direction[0] * away[1] - direction[1] * away[0] >= 0 ? 1 : -1;
};

/** What a label names, as a segment (a ring or the flag is a segment of no length), and the spots it may take. */
interface LabelSpots {
	names: readonly [Vec2, Vec2];
	spots: LabelSpot[];
}

/** The spots one label may take, planeLabels' own spot first, so a plane with room draws what it always drew. */
function spotsFor(state: VectorState, label: PlaneLabel, planeSize: number): LabelSpots {
	const own: LabelSpot = { at: label.at, away: label.away };
	const kind = setupOf(state).kind;
	const weight = kind === 'combine' ? MUTED_WEIGHT : ARROW_WEIGHT;
	switch (label.id) {
		case 'flag': {
			const target = requireFlag(setupOf(state)).target;
			return { names: [target, target], spots: [own, ...ringSpots(label.text, target, TARGET_RING_RADIUS, planeSize)] };
		}
		case 'zero':
			return { names: [ORIGIN, ORIGIN], spots: [own, ...ringSpots(label.text, ORIGIN, ZERO_RING_RADIUS, planeSize)] };
		case 'span': {
			const line = spanLine(state);
			if (!line) throw new Error('VectorBoard2D: a span label with no span line.');
			const lineWeight = kind === 'combine' ? SPAN_LINE_WEIGHT : OCHRE_WEIGHT;
			const halves = [line[1], line[0]].flatMap((end) => lineSpots(label.text, ORIGIN, end, -1, SPAN_SPOTS, lineWeight, planeSize, false));
			return { names: line, spots: [own, ...halves] };
		}
		case 'a':
		case 'b': {
			const tip = state[label.id];
			if (isZero(tip)) return { names: [ORIGIN, ORIGIN], spots: [own, ...ringSpots(label.text, ORIGIN, ZERO_RING_RADIUS, planeSize)] };
			return { names: [ORIGIN, tip], spots: [own, ...lineSpots(label.text, ORIGIN, tip, sideOf(ORIGIN, tip, label.away), ARROW_SPOTS, weight, planeSize, true)] };
		}
		case 'scaled':
		case 'scaledB': {
			const piece = combinePieces(state).find((candidate) => candidate.id === label.id);
			if (!piece) throw new Error(`VectorBoard2D: a "${label.text}" label with no arrow drawn.`);
			const spots = lineSpots(label.text, piece.from, piece.to, sideOf(piece.from, piece.to, label.away), ARROW_SPOTS, ARROW_WEIGHT, planeSize, piece.head);
			return { names: [piece.from, piece.to], spots: [own, ...spots] };
		}
		default:
			throw new Error(`VectorBoard2D: no spots for the "${label.id}" label on ${state.setupId}.`);
	}
}

/** A drawn line and the id of the label that names it. A label that names a point has a segment of no length. */
export interface NamedSegment {
	id: string;
	from: Vec2;
	to: Vec2;
}

/**
 * The arrows the plane names (a, b, c a, d b) as drawn, by label id. Whenever some clear layout allows it, no other
 * arrow is clearly nearer an arrow's label than its own, so the label doesn't read as the other arrow's name.
 */
export function arrowSegments(state: VectorState): NamedSegment[] {
	const drawn = [
		{ id: 'a', from: ORIGIN, to: state.a },
		{ id: 'b', from: ORIGIN, to: state.b },
		...combinePieces(state).map((piece) => ({ id: piece.id, from: piece.from, to: piece.to })),
	];
	return drawn.filter((arrow) => !isZero(subtract(arrow.to, arrow.from)));
}

/**
 * How much nearer another arrow may be before a label reads as its name, in grid units. Arrows share the origin and
 * often overlap (c a lies on a), so a label near them is near several at once; only a clearly nearer one counts.
 */
export const NEARNESS_MARGIN = 0.3;

/** A label's box stays at most this far from what it names, in grid units, so it still reads as that thing's name. */
export const NAMING_REACH = 1.5;

const distanceToBox = (point: Vec2, box: LabelBox): number =>
	Math.hypot(Math.max(box.left - point[0], 0, point[0] - box.right), Math.max(box.bottom - point[1], 0, point[1] - box.top));

/** True when the segment from `from` along `direction` enters the box (Liang–Barsky clipping). */
function segmentCrossesBox(from: Vec2, direction: Vec2, box: LabelBox): boolean {
	let enter = 0;
	let leave = 1;
	const edges: readonly (readonly [number, number])[] = [
		[-direction[0], from[0] - box.left],
		[direction[0], box.right - from[0]],
		[-direction[1], from[1] - box.bottom],
		[direction[1], box.top - from[1]],
	];
	for (const [toward, room] of edges) {
		if (toward === 0) {
			if (room < 0) return false;
			continue;
		}
		const share = room / toward;
		if (toward < 0) enter = Math.max(enter, share);
		else leave = Math.min(leave, share);
		if (enter > leave) return false;
	}
	return true;
}

/**
 * How far the point (x, y) is from the segment from `from` along `direction`, whose squared length is `size`. In plain
 * numbers, with no vector made on the way: a crowded layout asks this more often than anything else.
 */
function distanceToSegment(x: number, y: number, from: Vec2, direction: Vec2, size: number): number {
	const share = Math.min(Math.max(((x - from[0]) * direction[0] + (y - from[1]) * direction[1]) / size, 0), 1);
	const across = x - (from[0] + share * direction[0]);
	const up = y - (from[1] + share * direction[1]);
	return Math.sqrt(across * across + up * up);
}

/** The shortest distance from a segment to a box, in grid units: 0 when they touch. */
export function segmentToBox(from: Vec2, to: Vec2, box: LabelBox): number {
	const direction = subtract(to, from);
	const size = lengthSquared(direction);
	if (size === 0) return distanceToBox(from, box);
	if (segmentCrossesBox(from, direction, box)) return 0;
	const cornerDistance = (x: number, y: number) => distanceToSegment(x, y, from, direction, size);
	return Math.min(
		distanceToBox(from, box),
		distanceToBox(to, box),
		cornerDistance(box.left, box.bottom),
		cornerDistance(box.right, box.bottom),
		cornerDistance(box.right, box.top),
		cornerDistance(box.left, box.top),
	);
}

/** The flag's label goes first, so it keeps its pinned spot; the rest follow planeLabels' order. */
const placementOrder = (labels: readonly PlaneLabel[]) => [...labels.filter((label) => label.id === 'flag'), ...labels.filter((label) => label.id !== 'flag')];

/** Room kept between two labels, in pixels, so two names side by side never read as one ("a c a"). */
const LABEL_AIR_PX = 8;

const grow = (box: LabelBox, by: number): LabelBox => ({ left: box.left - by, right: box.right + by, bottom: box.bottom - by, top: box.top + by });

/** Covering an arrow, ring or dot costs more than covering an axis number, when nothing is clear. */
const DRAWN_HIT_COST = 3;

/** How many places the search for a clear layout may try. It passes over dead ends, so it needs a few hundred at the most. */
const SEARCH_BUDGET = 500;
/** The same for the layout that covers least, which weighs one against another. */
const LEAST_CROWDED_BUDGET = 4000;

interface Option {
	fitted: FittedLabel;
	box: LabelBox;
	/** The box grown by half of LABEL_AIR_PX on every side, for keeping two labels apart. */
	spaced: LabelBox;
	/** False when another arrow is clearly nearer the box than the label's own (NEARNESS_MARGIN); true for other labels. */
	nearest: boolean;
	/** What the box covers, weighted: arrows, rings and dots (DRAWN_HIT_COST each), axis-number rows and numbers; infinite past NAMING_REACH. */
	hits: number;
}

/** One label's options in spot order, each worked out on first use: most labels take their first spot. */
type LazyOptions = readonly (() => Option)[];

const lazily = (make: () => Option): (() => Option) => {
	let made: Option | null = null;
	return () => (made ??= make());
};

/** Each label in turn on its first free spot, or null when one is left without: mostly there is room, and few options are worked out. */
function firstSpots(options: readonly LazyOptions[], isUsable: (option: Option) => boolean, boxOf: (option: Option) => LabelBox): readonly Option[] | null {
	const chosen: Option[] = [];
	for (const labelOptions of options) {
		const free = labelOptions.find((make) => isUsable(make()) && !chosen.some((other) => boxesOverlap(boxOf(other), boxOf(make()))));
		if (!free) return null;
		chosen.push(free());
	}
	return chosen;
}

/**
 * The first layout, in spot order, where no label covers another label or anything drawn, or null when there is none
 * within the budget or some label has no clear spot at all. A depth-first search over each label's clear spots, which
 * passes over a spot at once when it leaves a later label nowhere to go.
 */
function clearLayout(options: readonly LazyOptions[], boxOf: (option: Option) => LabelBox, nearestOnly: boolean): readonly Option[] | null {
	const usable = (option: Option) => option.hits === 0 && (option.nearest || !nearestOnly);
	if (options.some((labelOptions) => !labelOptions.some((option) => usable(option())))) return null;
	const quick = firstSpots(options, usable, boxOf);
	if (quick) return quick;
	let budget = SEARCH_BUDGET;
	/** `left`: for each label still to place, its clear spots that no label in `chosen` covers. */
	const search = (chosen: readonly Option[], left: readonly (readonly Option[])[]): readonly Option[] | null => {
		if (left.length === 0) return chosen;
		const [own, ...later] = left;
		for (const option of own) {
			if (--budget < 0) return null;
			const stillLeft = later.map((spots) => spots.filter((other) => !boxesOverlap(boxOf(other), boxOf(option))));
			const found = stillLeft.some((spots) => spots.length === 0) ? null : search([...chosen, option], stillLeft);
			if (found) return found;
		}
		return null;
	};
	return search([], options.map((labelOptions) => labelOptions.map((make) => make()).filter(usable)));
}

const namesCollide = (chosen: readonly Option[]): boolean => chosen.some((option, index) => chosen.slice(index + 1).some((other) => boxesOverlap(option.box, other.box)));

/**
 * The layout that covers least among those where no name lies on another, or null when there is none: a name on a number
 * can still be told, two names on one spot can't. A spot that leaves a later label nowhere to go is passed over at once.
 */
function namesApartLayout(options: readonly LazyOptions[]): Option[] | null {
	const byHits = options.map((labelOptions) =>
		labelOptions
			.map((make) => make())
			.filter((option) => Number.isFinite(option.hits))
			.sort((one, two) => one.hits - two.hits),
	);
	const leastHits = (left: readonly (readonly Option[])[]) => left.reduce((sum, [least]) => sum + least.hits, 0);
	let budget = LEAST_CROWDED_BUDGET;
	let best: readonly Option[] | null = null;
	let bestHits = Number.POSITIVE_INFINITY;
	/** `left`: for each label still to place, its spots clear of every name in `chosen`. */
	const search = (chosen: readonly Option[], hits: number, left: readonly (readonly Option[])[]): void => {
		if (left.length === 0) {
			best = chosen;
			bestHits = hits;
			return;
		}
		const [own, ...later] = left;
		for (const option of own) {
			if (--budget < 0) return;
			const stillLeft = later.map((spots) => spots.filter((other) => !boxesOverlap(other.box, option.box)));
			if (stillLeft.some((spots) => spots.length === 0)) continue;
			if (hits + option.hits + leastHits(stillLeft) < bestHits) search([...chosen, option], hits + option.hits, stillLeft);
		}
	};
	if (byHits.every((spots) => spots.length > 0)) search([], 0, byHits);
	return best && [...best];
}

/** When nothing is clear: the layout one label at a time gives, unless two names share a spot and needn't. */
function leastCrowdedLayout(options: readonly LazyOptions[]): readonly Option[] {
	const greedy = oneByOneLayout(options);
	return namesCollide(greedy) ? (namesApartLayout(options) ?? greedy) : greedy;
}

/** One label at a time, each on the spot with the fewest overlaps so far (the earliest on a tie). */
function oneByOneLayout(options: readonly LazyOptions[]): Option[] {
	const chosen: Option[] = [];
	for (const labelOptions of options) {
		const score = (option: Option) => option.hits + DRAWN_HIT_COST * chosen.filter((other) => boxesOverlap(other.box, option.box)).length;
		const best = labelOptions.map((make) => make()).reduce((kept, option) => (score(option) < score(kept) ? option : kept));
		chosen.push(best);
	}
	return chosen;
}

/**
 * A spot that names no side of an arrow (around a ring, or past a tip) is moved straight inward until its box is
 * inside the plane, and stays centered: fitLabel would grow it toward the center from the spot instead.
 */
function centeredInside(at: Vec2, text: string, planeSize: number): FittedLabel {
	const [halfWidth, halfHeight] = labelHalfSize(text, planeSize);
	const reach = labelReach(planeSize);
	if (2 * halfWidth > 2 * reach) return fitLabel(at, null, text, planeSize);
	const keep = (value: number, half: number) => Math.min(Math.max(value, -reach + half), reach - half);
	return { at: [keep(at[0], halfWidth), keep(at[1], halfHeight)], attach: 'center' };
}

/** One label to place: what it names, the spots it may take in order, and what it may lie over. */
export interface LabelRequest extends LabelSpots {
	id: string;
	text: string;
	/** Ids of obstacles this label may cover, such as the shaft of the arrow it names. */
	mayCover?: readonly string[];
}

interface LayoutAmongOptions {
	/** In placement order: an earlier label gets the better spot. */
	requests: readonly LabelRequest[];
	obstacles: readonly Obstacle[];
	/** What the labels name, by label id, for telling which one a label is nearest to. */
	arrows: readonly NamedSegment[];
	planeSize: number;
	/** False when an axis number gives way to a label that covers it. */
	numbersCount: boolean;
}

interface LabelLayout {
	labels: PlacedLabel[];
	/** True when no layout was found that keeps every label clear, spaced and nearest its own arrow. */
	crowded: boolean;
}

/** Each request's places with what they cover, each worked out on first use. */
function optionsFor({ requests, obstacles, arrows, planeSize, numbersCount }: LayoutAmongOptions): readonly LazyOptions[] {
	const rows = numbersCount ? axisNumberRows(planeSize) : [];
	// Counted on top of their rows, so a label that can't clear a row at least misses the numbers themselves.
	const numbers = numbersCount ? axisNumberBoxes(planeSize) : [];
	return requests.map(({ id, text, names, spots, mayCover = [] }): LazyOptions => {
		const rivals = arrows.filter((arrow) => arrow.id !== id);
		const ownArrow = arrows.some((arrow) => arrow.id === id);
		const blocking = obstacles.filter((obstacle) => !mayCover.includes(obstacle.id));
		if (spots.length === 0) throw new Error(`layoutAmong: the "${text}" label has no spot to try.`);
		return spots.map((spot) => lazily((): Option => {
			const fitted = spot.fitted ?? (spot.away === null ? centeredInside(spot.at, text, planeSize) : fitLabel(spot.at, spot.away, text, planeSize));
			const box = fittedBox(fitted, text, planeSize);
			// A spot too far from what it names is never taken, not even when nothing is clear.
			const spaced = grow(box, (LABEL_AIR_PX / 2) * unitsPerPixel(planeSize));
			const reach = segmentToBox(names[0], names[1], box);
			const nearest = !ownArrow || rivals.every((rival) => segmentToBox(rival.from, rival.to, box) + NEARNESS_MARGIN >= reach);
			if (reach > NAMING_REACH) return { fitted, box, spaced, nearest, hits: Number.POSITIVE_INFINITY };
			const drawn = blocking.filter((obstacle) => obstacleHitsBox(obstacle, box)).length;
			const hits = DRAWN_HIT_COST * drawn + rows.filter((row) => boxesOverlap(row, box)).length + numbers.filter((number) => boxesOverlap(number, box)).length;
			return { fitted, box, spaced, nearest, hits };
		}));
	});
}

const spaced = (option: Option) => option.spaced;
const plain = (option: Option) => option.box;

const placedAt = (requests: readonly LabelRequest[], layout: readonly Option[]): PlacedLabel[] => requests.map(({ id, text }, index) => ({ id, text, ...layout[index].fitted }));

/** A layout that keeps every label clear, spaced and nearest its own arrow, or null: for a caller that would rather change its request than crowd. */
export function tidyLayout(among: LayoutAmongOptions): PlacedLabel[] | null {
	const tidy = clearLayout(optionsFor(among), spaced, true);
	return tidy && placedAt(among.requests, tidy);
}

/** Every label on a clear spot when one exists, else on its least crowded spot. */
export function layoutAmong(among: LayoutAmongOptions): LabelLayout {
	const options = optionsFor(among);
	// Clear layouts first, preferring labels nearest their own arrows, then air between labels; else the least crowded.
	const tidy = clearLayout(options, spaced, true);
	const layout =
		tidy ??
		clearLayout(options, plain, true) ??
		clearLayout(options, spaced, false) ??
		clearLayout(options, plain, false) ??
		leastCrowdedLayout(options);
	return { labels: placedAt(among.requests, layout), crowded: tidy === null };
}

/** span-reach and span-shape: every label clear of the others, of everything drawn and of the axis numbers. */
function placeCrowded(state: VectorState, planeSize: number): PlacedLabel[] {
	const requests = placementOrder(planeLabels(state)).map((label): LabelRequest => ({ id: label.id, text: label.text, ...spotsFor(state, label, planeSize) }));
	return layoutAmong({ requests, obstacles: planeObstacles(state, planeSize), arrows: arrowSegments(state), planeSize, numbersCount: true }).labels;
}

/** An arrow or a plain line on a setup other than the span ones, by the id of the name it carries. */
interface NamedLine {
	id: string;
	from: Vec2;
	to: Vec2;
	weight: number;
	head: boolean;
}

/** What those setups draw that a name can belong to or cover, as VectorPlane's scenes draw it. */
function namedLines(state: VectorState): readonly NamedLine[] {
	const { a, b } = state;
	const arrow = (id: string, from: Vec2, to: Vec2, weight = ARROW_WEIGHT): NamedLine => ({ id, from, to, weight, head: true });
	const plain = (id: string, from: Vec2, to: Vec2, weight = OCHRE_WEIGHT): NamedLine => ({ id, from, to, weight, head: false });
	switch (setupOf(state).kind) {
		case 'add': {
			const sum = add(a, b);
			return [arrow('a', ORIGIN, a), arrow('b', a, sum), ...(state.checked ? [arrow('sum', ORIGIN, sum, OCHRE_WEIGHT)] : [])];
		}
		case 'scale':
			return [arrow('a', ORIGIN, a), arrow('scaled', ORIGIN, scale(state.scalar, a), OCHRE_WEIGHT)];
		case 'cart': {
			const shadow = cartShadow(state);
			return [arrow('track', ORIGIN, b), arrow('a', ORIGIN, a), ...(shadow ? [plain('shadow', ORIGIN, shadow.tip)] : []), ...(shadow?.onBoard ? [plain('rails', shadow.tip, a, ARROW_WEIGHT)] : [])];
		}
		case 'align': {
			const tip = state.checked ? shadowTip(a, b) : null;
			return [arrow('a', ORIGIN, a), arrow('b', ORIGIN, b), ...(tip ? [plain('shadow', ORIGIN, tip), plain('drop', tip, b, ARROW_WEIGHT)] : [])];
		}
		case 'norms': {
			const corner: Vec2 = [a[0], 0];
			return [arrow('a', ORIGIN, a), plain('east leg', ORIGIN, corner), plain('north leg', corner, a)];
		}
		default:
			return [];
	}
}

/** Those lines and arrows, and trips-add's guess ring, as marks a name must not cover. */
const lineObstacles = (state: VectorState, planeSize: number): Obstacle[] => [
	...namedLines(state).flatMap(({ id, from, to, weight, head }) => (head ? arrowObstacles(id, from, to, weight, planeSize) : lineObstacle(id, from, to, weight, planeSize))),
	...(setupOf(state).kind === 'add' && !state.checked ? [disk('guess', state.guess, GUESS_RING_RADIUS, OCHRE_WEIGHT, planeSize)] : []),
];

/** Enough straight pieces for a circle that none strays a tenth of a pixel from it. */
const CIRCLE_PIECES = 72;

/** A circle around the origin, as the chords of its outline. */
export function circleObstacles(radius: number, planeSize: number): readonly Obstacle[] {
	const at = (piece: number): Vec2 => scale(radius, [Math.cos((2 * Math.PI * piece) / CIRCLE_PIECES), Math.sin((2 * Math.PI * piece) / CIRCLE_PIECES)]);
	return Array.from({ length: CIRCLE_PIECES }, (_, piece) => lineObstacle('circle', at(piece), at(piece + 1), OCHRE_WEIGHT, planeSize)).flat();
}

/** What is drawn without a name of its own: trips-add's other route, and city-walk's shapes. */
function unnamedMarks(state: VectorState, planeSize: number): readonly Obstacle[] {
	if (state.otherOrder) return [...arrowObstacles('other b', ORIGIN, state.b, ARROW_WEIGHT, planeSize), ...arrowObstacles('other a', state.b, add(state.a, state.b), ARROW_WEIGHT, planeSize)];
	if (setupOf(state).kind !== 'norms') return [];
	return drawnMeasures(state).flatMap((measure) => {
		const outline = ballOutline(measure, state.radius);
		if (outline.kind === 'circle') return circleObstacles(outline.radius, planeSize);
		return outline.points.flatMap((from, at) => lineObstacle('shape', from, outline.points[(at + 1) % outline.points.length], OCHRE_WEIGHT, planeSize));
	});
}

/** Every line, arrow, ring, shape and handle on the plane, on any setup, for what they hide of the axis numbers. */
export function drawnMarks(state: VectorState, planeSize: number): readonly Obstacle[] {
	const isSpan = ['combine', 'span-choice'].includes(setupOf(state).kind);
	const handles = handleIds(state).map((id) => handleObstacle(id, handlePoint(state, id), planeSize));
	return [...(isSpan ? planeObstacles(state, planeSize) : lineObstacles(state, planeSize)), ...unnamedMarks(state, planeSize), ...handles];
}

/**
 * The other setups' names keep the places describe.ts gives them, until two would lie on each other. Then each may move
 * along its own arrow or to its other side, as on the span setups, the fixed names (east, the circle's length) staying put.
 */
function placeApart(state: VectorState, planeSize: number): PlacedLabel[] {
	const lines = namedLines(state);
	const isGuess = (id: string) => id === 'guess';
	const requests = planeLabels(state).map((label): LabelRequest => {
		const own: LabelSpot = { at: label.at, away: label.away, fitted: fitLabel(label.at, label.away, label.text, planeSize) };
		const line = lines.find(({ id }) => id === label.id);
		const [from, to] = line ? [line.from, line.to] : isGuess(label.id) ? [state.guess, state.guess] : [label.at, label.at];
		const moves = (): LabelSpot[] => {
			if (line && !equals(from, to)) return lineSpots(label.text, from, to, sideOf(from, to, label.away), ARROW_SPOTS, line.weight, planeSize, line.head);
			if (!line && !isGuess(label.id)) return [];
			return ringSpots(label.text, from, isGuess(label.id) ? GUESS_RING_RADIUS : ZERO_RING_RADIUS, planeSize);
		};
		return { id: label.id, text: label.text, names: [from, to], spots: [own, ...moves()], mayCover: [label.id] };
	});
	const obstacles = lineObstacles(state, planeSize);
	const drawn = lines.filter(({ from, to }) => !equals(from, to));
	const fixedFirst = [...requests.filter(({ spots }) => spots.length === 1), ...requests.filter(({ spots }) => spots.length > 1)];
	const placeAll = (named: readonly LabelRequest[]) => layoutAmong({ requests: named, obstacles, arrows: drawn, planeSize, numbersCount: state.stage !== 'trips' }).labels;
	const labels = readableNames(fixedFirst, placeAll, planeSize);
	return requests.flatMap(({ id }) => labels.filter((label) => label.id === id));
}

/**
 * The labels of `requests`, less any that would have to lie on another on a plane too small for all of them (a 320px page
 * with a 24px font): two names on one spot can't be read, and the readouts under the plane say what each names. The one
 * that meets the most others gives way, of equals the later, and the rest are placed again in the room it leaves.
 */
function readableNames(requests: readonly LabelRequest[], placeAll: (named: readonly LabelRequest[]) => readonly PlacedLabel[], planeSize: number): readonly PlacedLabel[] {
	const labels = placeAll(requests);
	const boxes = labels.map((label) => fittedBox(label, label.text, planeSize));
	const meets = boxes.map((box, index) => boxes.filter((other, at) => at !== index && boxesOverlap(box, other)).length);
	const most = Math.max(...meets);
	return most === 0 ? labels : readableNames(requests.filter((_, index) => index !== meets.lastIndexOf(most)), placeAll, planeSize);
}

/** True when two of these labels lie on each other. */
export function labelsCollide(labels: readonly PlacedLabel[], planeSize: number): boolean {
	const boxes = labels.map((label) => fittedBox(label, label.text, planeSize));
	return boxes.some((box, index) => boxes.slice(index + 1).some((other) => boxesOverlap(box, other)));
}

/** Every label the plane draws at this size, fitted inside the plane (fitLabel) and apart from every other label. */
export function placedLabels(state: VectorState, planeSize: number): PlacedLabel[] {
	const kind = setupOf(state).kind;
	if (kind === 'combine' || kind === 'span-choice') return placeCrowded(state, planeSize);
	const usual = planeLabels(state).map((label) => ({ id: label.id, text: label.text, ...fitLabel(label.at, label.away, label.text, planeSize) }));
	return labelsCollide(usual, planeSize) ? placeApart(state, planeSize) : usual;
}
