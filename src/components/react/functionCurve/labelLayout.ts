// Where FunctionCurve's plane labels go at a given plane size, and which axis values Mafs numbers there: a number
// gives way where a dot or the ochre straight line covers it, and each label tries its sides in order and takes the
// first spot whose box clears the plane's edges, the drawn axis numbers, the dots, every drawn line, the axis lines
// and the labels placed before it. Pure, so scripts/check-boards.mjs places every label of every reachable state on
// the plane sizes phones and desktops draw. Design and reasoning: decision 0020.
// Week 3 (decision 0026): layoutLabels and numberedValuesFor run the same placement on any PlaneDrawing, with the new
// marks as obstacles; planeLabels and numberedValues stay the week-2 path for the published setups, and
// legStruckNumbers numbers a week-3 setup drawn on that path (ReLU on activation-slopes) with its dotted legs striking.
import { fraction } from '../boardMath.ts';
import { xNumbersWithRoom, yNumbersWithRoom } from '../boardScale.ts';
import { pieceCurve } from './functions.ts';
import { LABEL_DISTANCE, axisNumber, fitLabel, labelFitsAcross, planeScale, textBox, viewNumbers, type Attach, type LabelBox, type Scale, type View } from './model.ts';
import { WEIGHTS, optionalLabel, planeMarks, type Mark, type MarkColor, type MarkLabel, type Vec } from './marks.ts';
import { exactNumber, numberLine } from './numbers.ts';
import { TICK_HALF_LENGTH, areaTopEdge, floatCurvePoints, gridlineY, stripOutline, tickEnds, yAxisX, type PlaneDrawing, type PlaneView } from './planeModel.ts';
import type { CurveView } from './setups.ts';
import { curveViewFor, isWeek3Setup, type CurveState } from './state.ts';

/**
 * The narrowest plane the boards are designed for, in base px: a phone at 200 % zoom. There a required label that is wider
 * than the plane is a mistake in the board and throws. On a narrower one, in very large text, it is left out like any
 * other, since throwing would take the whole board away and the words around the plane say what it names.
 */
const NARROWEST_DESIGNED_PLANE = 76;

const isLeftOutForWidth = (text: string, planeSize: number, mayGiveWay: boolean): boolean => (mayGiveWay || planeSize < NARROWEST_DESIGNED_PLANE) && !labelFitsAcross(text, planeSize);

/** Every side a label can take, clockwise from the right. */
const SIDES: readonly Attach[] = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
/** Extra pixels tried beyond a label's first distance, nearest first, when every side is blocked. */
const FARTHER_STEPS = [0, 10, 20] as const;

/**
 * Mafs' axis numbers: 18px text (the board's font size), measured in Chromium on 2026-11-26 with their 3px halo: about
 * 11.5px a character, an x-axis number's ink from 4.9px to 21.9px below the axis and centered on its value, a y-axis
 * number's from 5px right of the axis and 7.1px below its value to 9.9px above.
 */
const AXIS_NUMBER_CHARACTER_WIDTH = 11.5;
const X_NUMBER_EXTENT = [-21.9, -4.9] as const;
const Y_NUMBER_OFFSET = 5;
const Y_NUMBER_EXTENT = [-7.1, 9.9] as const;
/** A Mafs Point's radius; a MovablePoint's translucent ring is wider. */
const DOT_RADIUS = 6;
const HANDLE_RING_RADIUS = 15;
/** Half the ochre straight line's stroke, in pixels: a number its edge reaches is struck through. */
const OCHRE_LINE_HALF_WEIGHT = Math.max(WEIGHTS.tangent, WEIGHTS.cornerLine) / 2;
/** Room a label keeps from a dot, past its radius. */
const DOT_CLEARANCE = 3;
/**
 * Room the tangent's and the corner line's labels keep from the ruler's end, past its radius: at DOT_CLEARANCE the
 * word reads as that dot's name.
 */
const LINE_LABEL_RULER_END_CLEARANCE = 16;
/** The labels that name a straight line, so they keep LINE_LABEL_RULER_END_CLEARANCE from the ruler's end. */
const LINE_LABELS: ReadonlySet<Mark['kind']> = new Set(['tangent', 'corner-line']);
/** Room a label's box (its halo included) keeps from lines, numbers and other labels, in pixels. */
const LABEL_CLEARANCE = 2;
/** Samples per curve piece when testing a label against it. */
const CURVE_SAMPLES = 96;

export interface PlacedLabel {
	text: string;
	color: MarkColor;
	attach: Attach;
	/** The point given to Mafs' Text, with attachDistance 0. */
	textAt: readonly [number, number];
	box: LabelBox;
	/** What the box still touches, if no spot was clear; empty when it is placed cleanly. */
	collisions: readonly string[];
}

/** The axis values the plane numbers, across and up. */
export interface AxisValues {
	x: readonly number[];
	y: readonly number[];
}

export interface NamedBox {
	name: string;
	box: LabelBox;
}

interface Obstacles {
	boxes: NamedBox[];
	dots: { name: string; at: Vec; radius: number }[];
	lines: { name: string; points: Vec[] }[];
}

const multiplesInside = (low: number, high: number, step: number): number[] => {
	const values: number[] = [];
	for (let value = Math.ceil(low / step) * step; value < high; value += step) {
		if (value > low && Math.abs(value) > 1e-9) values.push(value);
	}
	return values;
};

/** What numbering a plane's axes reads: a week-2 CurveView or a week-3 PlaneView, which may list its own numbers. */
type NumberedGrid = Pick<CurveView, 'view' | 'xLines' | 'yLines' | 'axisNames'> & Pick<PlaneView, 'numbered'>;

/**
 * The axis values a view can number: the plane's own list when it sets one (decision 0034), else every grid line
 * inside the view but 0. Where the axes are named, the top y grid number gives way to the name ("loss" sits where 10
 * would); a plane's own list is taken as given.
 */
export function gridNumbers(curveView: NumberedGrid): AxisValues {
	if (curveView.numbered) return curveView.numbered;
	const { x, y } = viewNumbers(curveView.view);
	const ys = multiplesInside(y[0], y[1], curveView.yLines);
	return { x: multiplesInside(x[0], x[1], curveView.xLines), y: curveView.axisNames ? ys.slice(0, -1) : ys };
}

/**
 * gridNumbers less those that would run into each other on a plane this size (decision 0037). Thinned before any mark
 * strikes a number, so the numbers a moving dot leaves don't change their step.
 */
function numbersWithRoom(curveView: NumberedGrid, planeSize: number): AxisValues {
	const grid = gridNumbers(curveView);
	const scale = planeScale(curveView.view, planeSize);
	return { x: xNumbersWithRoom(grid.x, curveView.xLines, scale.x, axisNumber), y: yNumbersWithRoom(grid.y, curveView.yLines, scale.y) };
}

const numberWidth = (value: number) => Array.from(axisNumber(value)).length * AXIS_NUMBER_CHARACTER_WIDTH;

/** The box Mafs' number at this x value covers, ink and halo (the extents above), in grid units. */
const xNumberBox = (value: number, scale: Scale): LabelBox => ({
	left: value - (numberWidth(value) / 2) * scale.x,
	right: value + (numberWidth(value) / 2) * scale.x,
	bottom: X_NUMBER_EXTENT[0] * scale.y,
	top: X_NUMBER_EXTENT[1] * scale.y,
});

/** The box Mafs' number at this y value covers, ink and halo (the extents above), in grid units. */
const yNumberBox = (value: number, scale: Scale): LabelBox => ({
	left: Y_NUMBER_OFFSET * scale.x,
	right: (Y_NUMBER_OFFSET + numberWidth(value)) * scale.x,
	bottom: value + Y_NUMBER_EXTENT[0] * scale.y,
	top: value + Y_NUMBER_EXTENT[1] * scale.y,
});

/** The boxes Mafs' numbers at these axis values cover on a plane this size. */
export function axisNumberBoxes(curveView: NumberedGrid, planeSize: number, values: AxisValues): NamedBox[] {
	const scale = planeScale(curveView.view, planeSize);
	const xBoxes = values.x.map((value) => ({ name: `x-axis number ${axisNumber(value)}`, box: xNumberBox(value, scale) }));
	const yBoxes = values.y.map((value) => ({ name: `y-axis number ${axisNumber(value)}`, box: yNumberBox(value, scale) }));
	return [...xBoxes, ...yBoxes];
}

/** A straight line through `point` with this slope, cut to the view's x range. */
const lineAcross = (view: View, point: Vec, slope: number): Vec[] => {
	const { x } = viewNumbers(view);
	return x.map((at) => [at, point[1] + slope * (at - point[0])] as Vec);
};

function markLine(mark: Mark, view: View): Vec[] | null {
	switch (mark.kind) {
		case 'curve': {
			const y = pieceCurve(mark.coefficients);
			const [from, to] = mark.domain;
			return Array.from({ length: CURVE_SAMPLES + 1 }, (_, index) => {
				const at = from + ((to - from) * index) / CURVE_SAMPLES;
				return [at, y(at)] as Vec;
			});
		}
		case 'ground':
		case 'ruler':
		case 'run-leg':
		case 'rise-leg':
			return [mark.from, mark.to];
		case 'tangent':
			return lineAcross(view, mark.point, mark.slope);
		case 'corner-line':
			return lineAcross(view, [0, 0], mark.slope);
		default:
			return null;
	}
}

/** The x- and y-axis lines, each where it lies inside the view. */
function axisLines(view: View): Obstacles['lines'] {
	const { x, y } = viewNumbers(view);
	const lines: Obstacles['lines'] = [];
	if (y[0] < 0 && 0 < y[1]) lines.push({ name: 'x-axis', points: [[x[0], 0], [x[1], 0]] });
	if (x[0] < 0 && 0 < x[1]) lines.push({ name: 'y-axis', points: [[0, y[0]], [0, y[1]]] });
	return lines;
}

/** The plane's dots: the point (its handle's ring while it moves) and the ruler's end. */
function dotsOf(marks: readonly Mark[]): Obstacles['dots'] {
	return marks.flatMap((mark) => {
		if (mark.kind !== 'point' && mark.kind !== 'ruler-end') return [];
		return [{ name: mark.kind, at: mark.at, radius: mark.kind === 'point' && mark.movable ? HANDLE_RING_RADIUS : DOT_RADIUS }];
	});
}

function obstaclesFor(state: CurveState, marks: readonly Mark[], planeSize: number): Obstacles {
	const curveView = curveViewFor(state);
	const lines: Obstacles['lines'] = [];
	for (const mark of marks) {
		const points = markLine(mark, curveView.view);
		if (points) lines.push({ name: mark.kind, points });
	}
	return { boxes: axisNumberBoxes(curveView, planeSize, numberedValues(state, planeSize, marks)), dots: dotsOf(marks), lines };
}

const grow = (box: LabelBox, byX: number, byY: number): LabelBox => ({ left: box.left - byX, right: box.right + byX, bottom: box.bottom - byY, top: box.top + byY });

const boxesOverlap = (one: LabelBox, two: LabelBox) => one.left < two.right && two.left < one.right && one.bottom < two.top && two.bottom < one.top;

/** True when the segment from `from` to `to` passes through the box (Liang–Barsky clipping). */
function segmentHitsBox(from: Vec, to: Vec, box: LabelBox): boolean {
	if (Math.max(from[0], to[0]) < box.left || Math.min(from[0], to[0]) > box.right) return false;
	if (Math.max(from[1], to[1]) < box.bottom || Math.min(from[1], to[1]) > box.top) return false;
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	let enter = 0;
	let leave = 1;
	const edges: [number, number][] = [
		[-dx, from[0] - box.left],
		[dx, box.right - from[0]],
		[-dy, from[1] - box.bottom],
		[dy, box.top - from[1]],
	];
	for (const [direction, room] of edges) {
		if (direction === 0) {
			if (room < 0) return false;
			continue;
		}
		const at = room / direction;
		if (direction < 0) enter = Math.max(enter, at);
		else leave = Math.min(leave, at);
		if (enter > leave) return false;
	}
	return true;
}

/** True when a dot of this radius (in pixels) reaches into the box; distances are measured in pixels. */
function dotHitsBox(at: Vec, radiusPixels: number, box: LabelBox, scale: Scale): boolean {
	const nearestX = Math.min(Math.max(at[0], box.left), box.right);
	const nearestY = Math.min(Math.max(at[1], box.bottom), box.top);
	return Math.hypot((nearestX - at[0]) / scale.x, (nearestY - at[1]) / scale.y) < radiusPixels;
}

/**
 * The axis values Mafs numbers in this state on a plane this size: the view's grid numbers with room (numbersWithRoom), less any
 * that a dot (the point's handle ring, the ruler's end) or the ochre straight line (the tangent or the corner line)
 * passes through, since Mafs draws the numbers under the marks and nothing moves them. The slide has no numbers.
 */
export function numberedValues(state: CurveState, planeSize: number, marks: readonly Mark[] = planeMarks(state)): AxisValues {
	if (state.stage === 'slide') return { x: [], y: [] };
	const curveView = curveViewFor(state);
	return unstruckNumbers(numbersWithRoom(curveView, planeSize), curveView.view, planeSize, dotsOf(marks), marks);
}

/** A line that strikes the axis numbers it crosses, with half its stroke in pixels. */
interface StrikingLine {
	points: readonly Vec[];
	halfWeight: number;
}

/** A ruler's muted dotted run and rise legs as lines that strike the numbers they cross (ruling 25). */
const legLines = (marks: readonly Mark[]): StrikingLine[] =>
	marks.flatMap((mark) => (mark.kind === 'run-leg' || mark.kind === 'rise-leg' ? [{ points: [mark.from, mark.to], halfWeight: mark.weight / 2 }] : []));

/**
 * The axis values a week-3 setup's plane numbers where it is drawn on the week-2 path (ReLU on activation-slopes):
 * numberedValues' numbers less any its dotted legs cross, as numberedValuesFor leaves them out on the float presets, so
 * one board treats its legs one way on every preset. A published setup keeps numberedValues, whose output is frozen.
 */
export function legStruckNumbers(state: CurveState, planeSize: number, marks: readonly Mark[] = planeMarks(state)): AxisValues {
	if (!isWeek3Setup(state)) throw new Error(`FunctionCurve: legStruckNumbers is for a week-3 setup; "${state.setupId}" is published and keeps numberedValues`);
	if (state.stage === 'slide') return numberedValues(state, planeSize, marks);
	const curveView = curveViewFor(state);
	return unstruckNumbers(numbersWithRoom(curveView, planeSize), curveView.view, planeSize, dotsOf(marks), marks, legLines(marks));
}

/**
 * The grid numbers no dot, no ochre straight line (the tangent or the corner line) and no other striking line passes
 * through, since Mafs draws the numbers under the marks and nothing moves them. The week-2 path passes no other lines.
 */
function unstruckNumbers(grid: AxisValues, view: View, planeSize: number, dots: Obstacles['dots'], marks: readonly Mark[], striking: readonly StrikingLine[] = []): AxisValues {
	const scale = planeScale(view, planeSize);
	const ochreLines = marks.flatMap((mark) => (mark.kind === 'tangent' || mark.kind === 'corner-line' ? [markLine(mark, view) ?? []] : []));
	const clear = (box: LabelBox) => {
		if (dots.some((dot) => dotHitsBox(dot.at, dot.radius, box, scale))) return false;
		const struck = grow(box, OCHRE_LINE_HALF_WEIGHT * scale.x, OCHRE_LINE_HALF_WEIGHT * scale.y);
		if (ochreLines.some((points) => points.some((point, index) => index > 0 && segmentHitsBox(points[index - 1], point, struck)))) return false;
		return !striking.some(({ points, halfWeight }) => {
			const reached = grow(box, halfWeight * scale.x, halfWeight * scale.y);
			return points.some((point, index) => index > 0 && segmentHitsBox(points[index - 1], point, reached));
		});
	};
	return { x: grid.x.filter((value) => clear(xNumberBox(value, scale))), y: grid.y.filter((value) => clear(yNumberBox(value, scale))) };
}

/** The room a label for this mark keeps from this dot, past its radius. */
const dotClearance = (mark: Mark, dot: Obstacles['dots'][number]) => (LINE_LABELS.has(mark.kind) && dot.name === 'ruler-end' ? LINE_LABEL_RULER_END_CLEARANCE : DOT_CLEARANCE);

/** Everything this mark's label box touches: lines, dots, axis numbers and labels already placed. */
function collisionsOf(mark: Mark, box: LabelBox, obstacles: Obstacles, placed: readonly PlacedLabel[], scale: Scale): string[] {
	const padded = grow(box, LABEL_CLEARANCE * scale.x, LABEL_CLEARANCE * scale.y);
	const hits: string[] = [];
	for (const line of obstacles.lines) {
		if (line.points.some((point, index) => index > 0 && segmentHitsBox(line.points[index - 1], point, padded))) hits.push(line.name);
	}
	for (const dot of obstacles.dots) {
		if (dotHitsBox(dot.at, dot.radius + dotClearance(mark, dot), box, scale)) hits.push(dot.name);
	}
	for (const other of obstacles.boxes) {
		if (boxesOverlap(padded, other.box)) hits.push(other.name);
	}
	for (const other of placed) {
		if (boxesOverlap(padded, other.box)) hits.push(`label "${other.text}"`);
	}
	return hits;
}

/** The sides a label tries: its own first, then the others nearest to it, alternating clockwise and back. */
export function sidesFrom(preferred: Attach): readonly Attach[] {
	const start = SIDES.indexOf(preferred);
	const order: Attach[] = [preferred];
	for (let step = 1; step <= SIDES.length / 2; step += 1) {
		for (const side of [SIDES[(start + step) % SIDES.length], SIDES[(start - step + SIDES.length) % SIDES.length]]) {
			if (!order.includes(side)) order.push(side);
		}
	}
	return order;
}

/**
 * A label's first distance from its anchor: a dot's labels start outside the dot (or the handle's ring), and a top
 * tick's past the tick's end. A target dot's label keeps LABEL_CLEARANCE more, so it never starts exactly on the edge
 * of the room the dot keeps (DOT_CLEARANCE), where rounding decides whether it touches.
 */
function firstDistance(mark: Mark): number {
	if (mark.kind === 'target-dot') return DOT_RADIUS + DOT_CLEARANCE + LABEL_CLEARANCE;
	if (mark.kind === 'top-tick') return TICK_HALF_LENGTH + LABEL_DISTANCE;
	if (mark.kind !== 'point') return LABEL_DISTANCE;
	return (mark.movable ? HANDLE_RING_RADIUS : DOT_RADIUS) + DOT_CLEARANCE;
}

/**
 * firstDistance on a week-3 plane, where a fixed dot's label keeps LABEL_CLEARANCE more as a target dot's does, for the
 * same reason. The week-2 path (planeLabels) keeps firstDistance, so its labels don't move.
 */
function drawingFirstDistance(mark: Mark): number {
	if (mark.kind === 'point' && !mark.movable) return DOT_RADIUS + DOT_CLEARANCE + LABEL_CLEARANCE;
	return firstDistance(mark);
}

/**
 * The order labels claim their spots: axis names (they have one place), the point's label, the ochre line's (tangent
 * or corner line), then the legs'.
 */
const PLACING_ORDER: readonly Mark['kind'][] = ['axis-name', 'point', 'tangent', 'corner-line', 'rise-leg', 'run-leg'];

/**
 * The first clear spot for a label: the nearest distance first, then its own anchor before the others along what it
 * names, then its own side first. When none is clear, the spot touching the fewest things, with what it touches.
 */
function bestSpot(
	mark: Mark,
	view: View,
	planeSize: number,
	obstacles: Obstacles,
	placed: readonly PlacedLabel[],
	onlySides?: readonly Attach[],
	distanceOf: (mark: Mark) => number = firstDistance,
): PlacedLabel {
	const scale = planeScale(view, planeSize);
	const label = mark.label!;
	const sidesAt = (first: Attach) => onlySides ?? (mark.kind === 'axis-name' ? [first] : sidesFrom(first));
	const places = [{ anchor: label.at, sides: sidesAt(label.attach) }, ...label.alsoAt.map((anchor) => ({ anchor, sides: sidesAt(label.alsoAttach ?? label.attach) }))];
	let best: PlacedLabel | null = null;
	for (const extra of FARTHER_STEPS) {
		for (const { anchor, sides } of places) {
			for (const attach of sides) {
				const fitted = fitLabel(view, anchor, attach, label.text, planeSize, distanceOf(mark) + extra);
				const box = textBox(scale, fitted.textAt, attach, label.text);
				const collisions = collisionsOf(mark, box, obstacles, placed, scale);
				const spot = { text: label.text, color: label.color, attach, textAt: fitted.textAt, box, collisions };
				if (collisions.length === 0) return spot;
				if (!best || collisions.length < best.collisions.length) best = spot;
			}
		}
	}
	return best!;
}

/**
 * The plane's labels at this size, in drawing order, each on the first clear spot (bestSpot). An optional label with
 * no clear spot, or wider than the plane (larger text on a small screen), is left out; any other keeps its
 * least-crowded spot and lists what it touches, which check-boards forbids on every reachable state.
 */
export function planeLabels(state: CurveState, planeSize: number): readonly PlacedLabel[] {
	const view = curveViewFor(state).view;
	const marks = planeMarks(state);
	const obstacles = obstaclesFor(state, marks, planeSize);
	// The axis names sit on their axes' ends; every other label keeps clear of the axis lines too.
	const withAxes: Obstacles = { ...obstacles, lines: [...obstacles.lines, ...axisLines(view)] };
	const labeled = marks.filter((mark) => mark.label);
	const ordered = [...labeled].sort((one, two) => PLACING_ORDER.indexOf(one.kind) - PLACING_ORDER.indexOf(two.kind));
	const placed: PlacedLabel[] = [];
	const byMark = new Map<Mark, PlacedLabel>();
	for (const mark of ordered) {
		const mayGiveWay = optionalLabel(mark, state.stage === 'slide');
		if (isLeftOutForWidth(mark.label!.text, planeSize, mayGiveWay)) continue;
		const spot = bestSpot(mark, view, planeSize, mark.kind === 'axis-name' ? obstacles : withAxes, placed);
		if (spot.collisions.length > 0 && mayGiveWay) continue;
		placed.push(spot);
		byMark.set(mark, spot);
	}
	return labeled.flatMap((mark) => byMark.get(mark) ?? []);
}

// ---- Week 3: any PlaneDrawing (decision 0026) ----

/**
 * The order labels claim their spots on a week-3 plane: gridline labels and axis names (each has one place), the
 * point's, the other dots' and ticks', the ochre straight lines', then the rest. Equal ranks keep drawing order.
 */
const DRAWING_PLACING_RANK: Readonly<Record<Mark['kind'], number>> = {
	'gridline-label': 0,
	'axis-name': 0,
	'axis-number': 0,
	point: 1,
	'target-dot': 2,
	'top-tick': 2,
	'ruler-end': 2,
	'open-dot': 2,
	'value-dot': 2,
	tangent: 3,
	'corner-line': 3,
	curve: 4,
	'float-curve': 4,
	area: 4,
	strip: 4,
	ground: 4,
	ruler: 4,
	'reading-line': 5,
	'rise-leg': 5,
	'run-leg': 5,
};

/** A gridline label keeps to its gridline: right of the y-axis on it, else just above or below it. */
const GRIDLINE_LABEL_SIDES: readonly Attach[] = ['e', 'ne', 'se'];

/** A gridline label's text: its value through the number formatter, so 1024 reads "1,024". */
function gridlineText(value: number): string {
	if (!Number.isSafeInteger(value)) throw new Error(`labelLayout: the gridline label ${value} is not a whole number`);
	return numberLine(exactNumber(fraction(value, 1))).visible;
}

/** The label a mark carries on this plane: its own, or for a gridline label one built beside the y-axis. */
function labelOf(mark: Mark, plane: PlaneView): MarkLabel | undefined {
	if (mark.kind !== 'gridline-label') return mark.label;
	const at: Vec = [yAxisX(plane.view), gridlineY(mark.y, plane.yScale)];
	return { text: gridlineText(mark.y), at, attach: 'e', color: 'axis', alsoAt: [] };
}

/** The lines a week-3 plane's labels clear: every drawn line, strip outline, reading line, tick and the area's top edge. */
function drawingLines(marks: readonly Mark[], plane: PlaneView, planeSize: number): Obstacles['lines'] {
	return marks.flatMap((mark): Obstacles['lines'] => {
		switch (mark.kind) {
			case 'float-curve':
				return [{ name: mark.kind, points: floatCurvePoints(mark, plane) }];
			case 'strip':
				return [{ name: mark.kind, points: stripOutline(mark) }];
			case 'area':
				// Only the top edge: the sides and the bottom lie on the axis or under the curve's own ends.
				return [{ name: 'area top edge', points: areaTopEdge(mark) }];
			case 'reading-line':
				return [{ name: mark.kind, points: [mark.from, mark.to] }];
			case 'top-tick':
				return [{ name: mark.kind, points: [...tickEnds(mark, plane.view, planeSize)] }];
			default: {
				const points = markLine(mark, plane.view);
				return points ? [{ name: mark.kind, points }] : [];
			}
		}
	});
}

/** A week-3 plane's dots: the week-2 ones, and target dots as dots of a Point's radius. */
function drawingDots(marks: readonly Mark[]): Obstacles['dots'] {
	return marks.flatMap((mark) => (mark.kind === 'target-dot' ? [{ name: mark.kind, at: mark.at, radius: DOT_RADIUS }] : dotsOf([mark])));
}

/** A curve mark's sampled line, as markLine gives it; markLine draws every curve, so a missing line is a bug. */
function curveLine(mark: Mark, view: View): Vec[] {
	const points = markLine(mark, view);
	if (points === null) throw new Error(`FunctionCurve: markLine gave no line for the ${mark.kind} mark`);
	return points;
}

/**
 * A straight line drawn as a `curve` mark that strikes the numbers it crosses: the ochre line (the layers board's
 * output) and muted dotted lines (its units). A plotted curve is an ink `curve` mark and never strikes. A ruler's
 * dotted legs are their own marks and strike too (legLines).
 */
const strikesNumbers = (mark: Mark): boolean => mark.color === 'ochre' || (mark.color === 'muted' && mark.lineStyle === 'dotted');

/**
 * The axis values Mafs numbers on this drawing at this size: the plane's grid numbers with room (numbersWithRoom) less any a dot or the ochre
 * straight line passes through, as numberedValues does, less any a strip's outline (its top or a side) crosses
 * (ruling 19), less any a striking curve mark crosses (strikesNumbers): the layers board's output, its one ochre
 * element, is a straight line across the plane as the tangent is, and its units are muted dotted lines (ruling 24), and
 * less any a ruler's dotted run or rise leg crosses (legLines), on the float presets and the chain board alike. The
 * plotted curve itself and reading lines never strike a number (ruling 25): the curve is the subject, and a reading
 * line points at its number on purpose. On a log y axis Mafs numbers
 * nothing on y; its gridline labels are label-layout entries instead.
 */
export function numberedValuesFor(drawing: PlaneDrawing, planeSize: number): AxisValues {
	const { plane, marks } = drawing;
	const grid = numbersWithRoom(plane, planeSize);
	const numbered = plane.yScale.kind === 'log' ? { x: grid.x, y: [] } : grid;
	const outlinesAndLines = marks.flatMap((mark): StrikingLine[] => {
		if (mark.kind === 'strip') return [{ points: stripOutline(mark), halfWeight: mark.weight / 2 }];
		if (mark.kind === 'curve' && strikesNumbers(mark)) return [{ points: curveLine(mark, plane.view), halfWeight: mark.weight / 2 }];
		return [];
	});
	const striking = [...outlinesAndLines, ...legLines(marks)];
	return unstruckNumbers(numbered, plane.view, planeSize, drawingDots(marks), marks, striking);
}

/**
 * A week-3 plane's labels at this size, in drawing order, each on the first clear spot (bestSpot). Gridline labels
 * are always required; for any other label the drawing says whether it may be left out when no spot is clear, or when
 * it is wider than the plane (a phone at 200% zoom). A required label with no clear spot keeps its least-crowded one
 * and lists what it touches; one wider than the plane throws, unless the drawing says that words on the board repeat it
 * (wordsRepeatLabels) or the plane is narrower than any board is designed for, which leave it out too. A caller that already has
 * numberedValuesFor(drawing, planeSize) passes it as `numbered`, so it isn't worked out twice.
 */
export function layoutLabels(drawing: PlaneDrawing, planeSize: number, numbered: AxisValues = numberedValuesFor(drawing, planeSize)): readonly PlacedLabel[] {
	const { plane, marks } = drawing;
	const obstacles: Obstacles = {
		boxes: axisNumberBoxes(plane, planeSize, numbered),
		dots: drawingDots(marks),
		lines: drawingLines(marks, plane, planeSize),
	};
	// The axis names sit on their axes' ends; every other label keeps clear of the axis lines too.
	const withAxes: Obstacles = { ...obstacles, lines: [...obstacles.lines, ...axisLines(plane.view)] };
	const labeled = marks.flatMap((mark) => {
		const label = labelOf(mark, plane);
		return label ? [{ mark, withLabel: { ...mark, label } }] : [];
	});
	const ordered = [...labeled].sort((one, two) => DRAWING_PLACING_RANK[one.mark.kind] - DRAWING_PLACING_RANK[two.mark.kind]);
	const placed: PlacedLabel[] = [];
	const byMark = new Map<Mark, PlacedLabel>();
	for (const { mark, withLabel } of ordered) {
		const gridline = mark.kind === 'gridline-label';
		const mayGiveWay = !gridline && drawing.optionalLabel(mark);
		if (isLeftOutForWidth(withLabel.label.text, planeSize, mayGiveWay || drawing.wordsRepeatLabels === true)) continue;
		// A label held to its own side (decision 0034) tries only that side, still at each farther step.
		const sides = gridline ? GRIDLINE_LABEL_SIDES : withLabel.label.ownSideOnly ? [withLabel.label.attach] : undefined;
		const spot = bestSpot(withLabel, plane.view, planeSize, mark.kind === 'axis-name' ? obstacles : withAxes, placed, sides, drawingFirstDistance);
		if (spot.collisions.length > 0 && mayGiveWay) continue;
		placed.push(spot);
		byMark.set(mark, spot);
	}
	return labeled.flatMap(({ mark }) => byMark.get(mark) ?? []);
}

/** The values Mafs numbers on an axis, as its label function: "" for every grid line left unnumbered. */
export function axisLabels(values: readonly number[]): (value: number) => string {
	return (value) => (values.some((numbered) => Math.abs(numbered - value) < 1e-9) ? axisNumber(value) : '');
}
