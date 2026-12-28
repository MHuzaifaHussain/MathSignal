// What FunctionCurve's plane and slope strip draw, in order, as plain data: every mark's color, line style and weight
// is decided here, and CurvePlane.tsx and SlopeStrip.tsx only map the list to Mafs. So scripts/check-boards.mjs can
// enumerate every reachable state and check that exactly one mark is ochre and every label is ink.
// Design and reasoning: decision 0020.
import { absoluteFraction, fraction, toNumber, type Fraction } from '../boardMath.ts';
import type { LineStyle } from '../planeLines.tsx';
import type { AnyFloatCurveId, FloatFunction } from './floatCurves.ts';
import { derivativeCoefficients, isFloatCurve, slopeAt, type Piece } from './functions.ts';
import { asFloat, axisNumber, curveRuler, curveSlope, curveValue, numberText, type Attach, type View } from './model.ts';
import { numberLine, positionLine, type BoardNumber } from './numbers.ts';
import type { PlaneDrawing, PlaneView } from './planeModel.ts';
import type { CurveView, StripView } from './setups.ts';
import { covered, curveFor, curveViewFor, exactCurveFor, hOf, lineSlopeOf, pointOf, type CurveState } from './state.ts';

/** 'axis' is the axes' own color, for the strip's numbers, drawn here so they clear the open dots (STRIP_NUMBER_OFFSET). */
export type MarkColor = 'ink' | 'muted' | 'ochre' | 'axis';
/** What fills a dot's middle: the board's own color, so an open dot reads as "no value here". */
export type MarkFill = 'board';
export type Vec = readonly [number, number];

export interface MarkLabel {
	text: string;
	at: Vec;
	attach: Attach;
	color: MarkColor;
	/** Other anchors along what the label names, tried in order when every side of `at` is blocked (labelLayout.ts). */
	alsoAt: readonly Vec[];
	/** The side tried first at those other anchors, when it isn't `attach` (decision 0037). */
	alsoAttach?: Attach;
	/**
	 * Keeps the label on its attach side, farther out or left out when that side is blocked, never moved to another
	 * side (decision 0034: a number drawn left of the y-axis must not cross to the right of it). Unset, it may take any side.
	 */
	ownSideOnly?: true;
}

interface MarkStyle {
	color: MarkColor;
	lineStyle: LineStyle;
	weight: number;
	label?: MarkLabel;
}

export type Mark = MarkStyle &
	(
		| { kind: 'curve'; coefficients: readonly Fraction[]; domain: Vec }
		| { kind: 'ground'; from: Vec; to: Vec }
		| { kind: 'ruler'; from: Vec; to: Vec }
		| { kind: 'run-leg' | 'rise-leg'; from: Vec; to: Vec }
		| { kind: 'tangent'; point: Vec; slope: number }
		| { kind: 'corner-line'; slope: number }
		| { kind: 'ruler-end' | 'point'; at: Vec; movable: boolean }
		| { kind: 'open-dot'; at: Vec; fill: MarkFill }
		| { kind: 'value-dot'; at: Vec }
		| { kind: 'axis-name'; at: Vec }
		| { kind: 'axis-number'; at: Vec }
		// Week 3 (decision 0026). A float curve is sampled from its value or its slope; on a log plane its values, and a
		// gridline label's y, are values the plane's yScale transforms (planeModel.ts). Every other coordinate is plotted.
		// A curve that depends on a value the reader sets can't be one catalog entry, so its mark may carry the function
		// itself, the one thing here that isn't plain data. It has an id of its own, for a snapshot to store in its place
		// (decision 0036).
		| { kind: 'float-curve'; curve: AnyFloatCurveId | FloatFunction<string>; of: 'value' | 'slope'; domain: Vec }
		| { kind: 'strip'; from: Vec; to: Vec }
		| { kind: 'area'; pieces: readonly { coefficients: readonly Fraction[]; domain: Vec }[] }
		| { kind: 'target-dot'; at: Vec }
		| { kind: 'reading-line'; from: Vec; to: Vec }
		| { kind: 'top-tick'; at: Vec }
		| { kind: 'gridline-label'; y: number }
	);

/**
 * Line weights in pixels. The tangent and the corner line are heavier, so the one ochre line stands out by weight too.
 * A filled dot has no stroke weight; an open dot's ring and a target dot's ring are 2px. A shaded area has no outline:
 * its top edge is the curve drawn over it.
 */
export const WEIGHTS = {
	curve: 2.5,
	ruler: 2.5,
	tangent: 3,
	leg: 2,
	cornerLine: 3,
	ground: 1.5,
	dot: 0,
	openDot: 2,
	strip: 2,
	area: 0,
	targetDot: 2,
	readingLine: 1.5,
	tick: 2,
} as const;

/**
 * How far from the y-axis the strip's numbers start, right or left, in pixels: clear of an open dot on the axis (Mafs'
 * 6px radius and half its 2px ring) and of the numbers' own 1.5px halo. Mafs' own axis numbers start 5px out, under
 * the dot.
 */
export const STRIP_NUMBER_OFFSET = 10;

/** Rise and run legs are labeled only when they are long enough to hold a label (|h| ≥ 0.5). */
export const LABELED_RUN = 0.5;

export type OchreElement = 'corner-line' | 'tangent' | 'ruler';

/** True when the plane draws the tangent: Tangent or Slope curve, a tangent exists here, and the corner line is off. */
export function drawsTangent(state: CurveState): boolean {
	if (covered(state) || state.linesOn) return false;
	if (state.stage !== 'tangent' && state.stage !== 'slope-curve') return false;
	return curveSlope(curveFor(state), pointOf(state)).kind === 'value';
}

/** The one ochre element: the corner line while its switch is on, else the tangent when drawn, else the ruler. */
export function ochreElement(state: CurveState): OchreElement {
	if (state.linesOn) return 'corner-line';
	return drawsTangent(state) ? 'tangent' : 'ruler';
}

/** A point on the curve where the plane draws it; an exact height goes through toNumber, as before week 3. */
const asVec = (point: { x: Fraction; y: BoardNumber }): Vec => [toNumber(point.x), asFloat(point.y)];
/** An ink label for a mark: its text, anchor and first side, and the other anchors it may move to. */
export const markLabel = (text: string, at: Vec, attach: Attach, alsoAt: readonly Vec[] = []): MarkLabel => ({ text, at, attach, color: 'ink', alsoAt });

/** Points along a segment, as fractions of the way from `from` to `to`. */
const along = (from: Vec, to: Vec, fractions: readonly number[]): Vec[] => fractions.map((t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
/** Where else a leg's label may sit: a third and two thirds of the way along it. */
const LEG_FRACTIONS = [1 / 3, 2 / 3] as const;

/** True when the value lies in the range, ends included. */
export const insideRange = (value: number, [low, high]: readonly [Fraction, Fraction]): boolean => value >= toNumber(low) && value <= toNumber(high);

/** Points on the line through `point` with this slope at these x offsets from it, keeping those inside the view. */
function onLineIn(view: View, point: Vec, slope: number, offsets: readonly number[]): Vec[] {
	return offsets.map((offset): Vec => [point[0] + offset, point[1] + slope * offset]).filter((at) => insideRange(at[0], view.x) && insideRange(at[1], view.y));
}

const onLine = (state: CurveState, point: Vec, slope: number, offsets: readonly number[]): Vec[] => onLineIn(curveViewFor(state).view, point, slope, offsets);

/** The stretch of x a piece covers on the board: an open end runs to the view's edge. */
export const pieceDomain = (piece: Piece, left: number, right: number): Vec => [
	piece.from === null ? left : toNumber(piece.from),
	piece.to === null ? right : toNumber(piece.to),
];

function curveMarks(state: CurveState): Mark[] {
	const view = curveViewFor(state).view;
	const left = toNumber(view.x[0]);
	const right = toNumber(view.x[1]);
	const curve = curveFor(state);
	// A float curve is one sampled plot across the view; CurvePlane draws it through planeModel's domain rule.
	if (isFloatCurve(curve)) return [{ kind: 'float-curve', curve: curve.id, of: 'value', domain: [left, right], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.curve }];
	const f = exactCurveFor(state);
	if (state.stage === 'slide') {
		// The slide starts at the ground: x² for x ≥ 0 in ink, and the ground left of it muted.
		return [
			{ kind: 'ground', from: [left, 0], to: [0, 0], color: 'muted', lineStyle: 'solid', weight: WEIGHTS.ground },
			{ kind: 'curve', coefficients: f.pieces[0].coefficients, domain: [0, right], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.curve },
		];
	}
	// Each piece is its own plot over its own stretch, so a corner stays sharp.
	return f.pieces.map((piece) => ({
		kind: 'curve' as const,
		coefficients: piece.coefficients,
		domain: pieceDomain(piece, left, right),
		color: 'ink' as const,
		lineStyle: 'solid' as const,
		weight: WEIGHTS.curve,
	}));
}

function legLabels(state: CurveState, rise: BoardNumber): { run: string; rise: string } {
	const h = hOf(state);
	if (state.stage === 'slide') {
		// The slide is drawn only on the Bowl, an exact curve.
		if (rise.kind !== 'exact') throw new Error(`FunctionCurve: the slide's rise on "${state.preset}" is not exact`);
		const up = rise.value.numerator >= 0;
		return { run: `${numberText(absoluteFraction(h))} across`, rise: `${numberText(absoluteFraction(rise.value))} ${up ? 'up' : 'down'}` };
	}
	return { run: `run ${positionLine(h).visible}`, rise: `rise ${numberLine(rise).visible}` };
}

/** A ruler as drawn: its ends, which way it climbs and runs, its leg words (null for unlabeled legs), and its color. */
export interface RulerShape {
	start: Vec;
	end: Vec;
	riseSign: number;
	runPositive: boolean;
	/** The legs' words; `rise` is null where the rise leg carries no label. */
	words: { run: string; rise: string | null } | null;
	ochre: boolean;
}

/** The dotted run and rise legs, the dashed ruler and its end, with the legs' labels where the shape gives words. */
export function rulerShapeMarks({ start, end, riseSign, runPositive, words, ochre }: RulerShape): Mark[] {
	const corner: Vec = [end[0], start[1]];
	const runMiddle: Vec = [(start[0] + corner[0]) / 2, start[1]];
	const riseMiddle: Vec = [corner[0], (corner[1] + end[1]) / 2];
	// The run label sits on the side of the run leg away from the rise; the rise label outside the triangle.
	const runAttach: Attach = riseSign > 0 ? 's' : 'n';
	const riseAttach: Attach = runPositive ? 'e' : 'w';
	const riseWords = words?.rise ?? null;
	return [
		{ kind: 'run-leg', from: start, to: corner, color: 'muted', lineStyle: 'dotted', weight: WEIGHTS.leg, label: words ? markLabel(words.run, runMiddle, runAttach, along(start, corner, LEG_FRACTIONS)) : undefined },
		{
			kind: 'rise-leg',
			from: corner,
			to: end,
			color: 'muted',
			lineStyle: 'dotted',
			weight: WEIGHTS.leg,
			label: riseWords !== null && riseSign !== 0 ? markLabel(riseWords, riseMiddle, riseAttach, along(corner, end, LEG_FRACTIONS)) : undefined,
		},
		{ kind: 'ruler', from: start, to: end, color: ochre ? 'ochre' : 'ink', lineStyle: 'dashed', weight: WEIGHTS.ruler },
		{ kind: 'ruler-end', at: end, movable: false, color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot },
	];
}

function rulerMarks(state: CurveState, ochre: OchreElement): Mark[] {
	const r = curveRuler(curveFor(state), pointOf(state), hOf(state));
	const labeled = Math.abs(toNumber(r.run)) >= LABELED_RUN;
	// Only labeled legs format their numbers: a short float ruler's rise can round to 0 (tanh at 4, h = 0.01), which the
	// formatter refuses, and such a rise is never printed (spec rule 5).
	const words = labeled ? legLabels(state, r.rise) : null;
	return rulerShapeMarks({ start: asVec(r.start), end: asVec(r.end), riseSign: Math.sign(asFloat(r.rise)), runPositive: r.run.numerator > 0, words, ochre: ochre === 'ruler' });
}

/**
 * The ochre tangent through `at` with this slope. "tangent" sits along the line, `step` across from the point (one
 * unit by default), on the side that stays inside the view unless `side` names it: a narrow plane needs a shorter step,
 * and a steep line a chosen side (decision 0034).
 */
export function tangentShape(at: Vec, slope: number, view: View, step = 1, side?: -1 | 1): Mark {
	const toLeft = side === undefined ? at[0] - step >= toNumber(view.x[0]) + step / 2 && slope > 0 : side === -1;
	const direction = toLeft ? -1 : 1;
	const labelAt: Vec = [at[0] + direction * step, at[1] + direction * step * slope];
	return {
		kind: 'tangent',
		point: at,
		slope,
		color: 'ochre',
		lineStyle: 'solid',
		weight: WEIGHTS.tangent,
		// Above-left or below-right of a rising line, above-right of a falling or flat one, so the word clears the line.
		label: markLabel('tangent', labelAt, slope > 0 ? (toLeft ? 'nw' : 'se') : 'ne', onLineIn(view, at, slope, [0.5, 1.5, -0.5, -1, -1.5].map((offset) => direction * offset * step))),
	};
}

const tangentMark = (state: CurveState, slope: BoardNumber): Mark => tangentShape(asVec(pointOnCurve(state)), asFloat(slope), curveViewFor(state).view);

const pointOnCurve = (state: CurveState): { x: Fraction; y: BoardNumber } => {
	const x = pointOf(state);
	return { x, y: curveValue(curveFor(state), x) };
};

/** The line s·x through the corner, labeled below it on the side where it stays inside the view. */
function cornerLineMark(state: CurveState): Mark {
	const s = lineSlopeOf(state);
	const value = toNumber(s);
	const labelX = value >= 0 ? 1.6 : -1.6;
	return {
		kind: 'corner-line',
		slope: value,
		color: 'ochre',
		lineStyle: 'solid',
		weight: WEIGHTS.cornerLine,
		label: markLabel(
			`slope ${numberText(s)} line`,
			[labelX, labelX * value],
			value >= 0 ? 'se' : 'sw',
			onLine(state, [0, 0], value, [1.2, 2, 0.8, -1.2, -1.6, -2].map((x) => Math.sign(labelX) * x)),
		),
	};
}

function pointMark(state: CurveState): Mark {
	const point = pointOnCurve(state);
	const start = asVec(point);
	const text = state.stage === 'slide' ? 'you' : `(${positionLine(point.x).visible}, ${numberLine(point.y).visible})`;
	return { kind: 'point', at: start, movable: !covered(state), color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: markLabel(text, start, 'w') };
}

function stageAxisNames(state: CurveState): Mark[] {
	const curveView = curveViewFor(state);
	if (!curveView.axisNames || state.stage === 'slide') return [];
	const right = toNumber(curveView.view.x[1]);
	const top = toNumber(curveView.view.y[1]);
	return [
		{ kind: 'axis-name', at: [right, 0], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: markLabel(curveView.axisNames.x, [right, 0], 'n') },
		{ kind: 'axis-name', at: [0, top], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: markLabel(curveView.axisNames.y, [0, top], 'e') },
	];
}

/**
 * Everything the plane draws, bottom to top: the curve, the rise and run legs, the ruler and its end, the tangent or
 * the corner line, then the point on top. Exactly one mark is ochre.
 */
export function planeMarks(state: CurveState): readonly Mark[] {
	const ochre = ochreElement(state);
	const slope = curveSlope(curveFor(state), pointOf(state));
	const marks: Mark[] = [...stageAxisNames(state), ...curveMarks(state), ...rulerMarks(state, ochre)];
	if (drawsTangent(state) && slope.kind === 'value') marks.push(tangentMark(state, slope.value));
	if (state.linesOn) marks.push(cornerLineMark(state));
	marks.push(pointMark(state));
	return marks;
}

/**
 * The slope strip under the plane in the Slope curve stage: f′ piece by piece in ink, open dots where it jumps (no
 * value is drawn at a corner), and an ink dot at (a, f′(a)) where the slope exists.
 */
export function stripMarks(state: CurveState): readonly Mark[] {
	if (state.stage !== 'slope-curve' || covered(state)) return [];
	const curveView = curveViewFor(state);
	const curve = curveFor(state);
	const lines = isFloatCurve(curve) ? floatSlopeMarks(state) : exactSlopeMarks(state);
	return [...lines, ...stripNumberMarks(curveView)];
}

/** A float curve's slope across the view, and an ink dot at (a, f′(a)): a float curve has no corners. */
function floatSlopeMarks(state: CurveState): Mark[] {
	const curve = curveFor(state);
	if (!isFloatCurve(curve)) throw new Error(`FunctionCurve: ${curve.id} is not a float curve`);
	const { view } = curveViewFor(state);
	const slope = curveSlope(curve, pointOf(state));
	if (slope.kind !== 'value') throw new Error(`FunctionCurve: ${curve.id} has no slope at ${toNumber(pointOf(state))}`);
	return [
		{ kind: 'float-curve', curve: curve.id, of: 'slope', domain: [toNumber(view.x[0]), toNumber(view.x[1])], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.curve },
		{ kind: 'value-dot', at: [toNumber(pointOf(state)), asFloat(slope.value)], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot },
	];
}

/** f′ piece by piece, open dots where it jumps, and the value dot where the slope exists. */
function exactSlopeMarks(state: CurveState): Mark[] {
	const f = exactCurveFor(state);
	const { view } = curveViewFor(state);
	const left = toNumber(view.x[0]);
	const right = toNumber(view.x[1]);
	const marks: Mark[] = f.pieces.map((piece) => ({
		kind: 'curve' as const,
		coefficients: derivativeCoefficients(piece.coefficients),
		domain: pieceDomain(piece, left, right),
		color: 'ink' as const,
		lineStyle: 'solid' as const,
		weight: WEIGHTS.curve,
	}));
	for (const piece of f.pieces.slice(1)) {
		const at = piece.from as Fraction;
		const slope = slopeAt(f, at);
		if (slope.kind !== 'corner') continue;
		for (const value of [slope.left, slope.right]) {
			marks.push({ kind: 'open-dot', at: [toNumber(at), toNumber(value)], fill: 'board', color: 'ink', lineStyle: 'solid', weight: WEIGHTS.openDot });
		}
	}
	const here = slopeAt(f, pointOf(state));
	if (here.kind === 'exact') {
		marks.push({ kind: 'value-dot', at: [toNumber(pointOf(state)), toNumber(here.value)], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot });
	}
	return marks;
}

/** The strip's own y numbers, clear of the y-axis, and its name. */
function stripNumberMarks(curveView: CurveView): Mark[] {
	const marks: Mark[] = [];
	const { strip } = curveView;
	for (const value of strip.labels.filter((entry) => entry !== 0)) {
		const side: Attach = strip.leftNumbers.includes(value) ? 'w' : 'e';
		const number: MarkLabel = { text: axisNumber(value), at: [0, value], attach: side, color: 'axis', alsoAt: [] };
		marks.push({ kind: 'axis-number', at: [0, value], color: 'axis', lineStyle: 'solid', weight: WEIGHTS.dot, label: number });
	}
	const name = stripNameLabel(curveView);
	marks.push({ kind: 'axis-name', at: name.at, color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: name });
	return marks;
}

/**
 * The strip's name, "slope", hanging from the strip's top edge so it sits inside the strip: below and right of the
 * top-left corner, or below and to one side of the y-axis's top (the view's nameSpot).
 */
export function stripNameLabel(curveView: CurveView): MarkLabel {
	const top = curveView.strip.y[1];
	switch (curveView.strip.nameSpot) {
		case 'top-left':
			return markLabel('slope', [toNumber(curveView.view.x[0]), top], 'se');
		case 'top-left-of-axis':
			return markLabel('slope', [0, top], 'sw');
		case 'top-right-of-axis':
			return markLabel('slope', [0, top], 'se');
		case 'top-right':
			return markLabel('slope', [toNumber(curveView.view.x[1]), top], 'sw');
	}
}

/** The step of the strip's grid lines: the smallest gap between its numbered values. */
export function stripLineStep(strip: StripView): number {
	return Math.min(...strip.labels.slice(1).map((value, index) => value - strip.labels[index]));
}

// ---- Float presets (decision 0026): the plane and the strip as week-3 drawings ----

const LINEAR = { kind: 'linear' } as const;
/** The marks whose labels repeat a readout (the rise and run, the tangent's slope, the line's slope s). */
const OPTIONAL_LABEL_KINDS: ReadonlySet<Mark['kind']> = new Set(['tangent', 'rise-leg', 'run-leg', 'corner-line']);

/**
 * True for a label left out when no spot is clear: each repeats a readout (the point, the rise and run, the tangent's
 * slope, the line's slope s), so a crowded small plane drops it rather than draw it over something. The axis names
 * and "you" on the slide, which the page refers to, are never left out.
 */
export const optionalLabel = (mark: Mark, onSlide = false): boolean => OPTIONAL_LABEL_KINDS.has(mark.kind) || (mark.kind === 'point' && !onSlide);
/** Strip edges are written in quarters; a value off that grid is a mistake in setups.ts. */
const STRIP_EDGE_DENOMINATOR = 4;

function stripEdge(value: number): Fraction {
	const scaled = value * STRIP_EDGE_DENOMINATOR;
	if (!Number.isInteger(scaled)) throw new Error(`FunctionCurve: the strip edge ${value} is not a multiple of 1/${STRIP_EDGE_DENOMINATOR}`);
	return fraction(scaled, STRIP_EDGE_DENOMINATOR);
}

/** A float preset's plane as a week-3 drawing, which DrawnPlane and layoutLabels take: the same marks as planeMarks. */
export function rulerDrawing(state: CurveState): PlaneDrawing {
	const curveView = curveViewFor(state);
	const plane: PlaneView = { view: curveView.view, equalScale: curveView.equalScale, xLines: curveView.xLines, yLines: curveView.yLines, axisNames: curveView.axisNames, yScale: LINEAR };
	// The wrapper passes the mark alone: optionalLabel's second parameter is onSlide, which layoutLabels must not set.
	return { plane, marks: planeMarks(state), optionalLabel: (mark) => optionalLabel(mark) };
}

/** A float preset's slope strip as a week-3 drawing, which DrawnStrip takes: the plane's x range, the strip's own y. */
export function floatStripDrawing(state: CurveState): PlaneDrawing {
	const curveView = curveViewFor(state);
	const { strip } = curveView;
	const view = { x: curveView.view.x, y: [stripEdge(strip.y[0]), stripEdge(strip.y[1])] as const };
	const plane: PlaneView = { view, equalScale: false, xLines: curveView.xLines, yLines: stripLineStep(strip), axisNames: null, yScale: LINEAR };
	return { plane, marks: stripMarks(state), optionalLabel: () => false };
}
