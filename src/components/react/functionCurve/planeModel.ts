// What a week-3 FunctionCurve plane is, beside the week-2 CurveView: its view, grid and axis names, a linear or log y
// scale, and the marks a family draws on it. Also the geometry both the drawing (CurvePlane.tsx, SlopeStrip.tsx) and
// the label layout (labelLayout.ts) take from a mark, so the two never sample a curve two ways. Pure, so
// scripts/check-boards.mjs checks it. Design and reasoning: decision 0026.
import { toNumber } from '../boardMath.ts';
import { floatCurveOf, type AnyFloatCurveId } from './floatCurves.ts';
import { pieceCurve } from './functions.ts';
import { viewNumbers, type View } from './model.ts';
import { WEIGHTS, markLabel, type Mark, type Vec } from './marks.ts';

/**
 * A log scale plots log_b(y) on a linear view, since Mafs has only linear coordinates: Mafs' own grid lines fall on
 * every power of b with yLines 1, and `labeled` are the powers written beside them (gridline-label marks).
 * `gridlines` is descriptive only: the whole-candy powers b^k, k >= 0, in the view. Mafs also draws the lines below
 * b⁰ = 1 that the view holds (Doubling's 2⁻¹), which the field leaves out; nothing draws from it.
 */
export type YScale = { kind: 'linear' } | { kind: 'log'; base: number; gridlines: readonly number[]; labeled: readonly number[] };

export interface PlaneView {
	view: View;
	/** True where the reader judges steepness, so one unit is as long across as up; the view must then be square. */
	equalScale: boolean;
	/** Grid spacing; Mafs numbers these lines (none on a log y axis). */
	xLines: number;
	yLines: number;
	/** Axis names drawn on the plane, only where the letters differ from x and y. */
	axisNames: { x: string; y: string } | null;
	yScale: YScale;
	/**
	 * The axis values Mafs numbers, when a family numbers its own axes (decision 0034: the Logit plane numbers nothing
	 * and draws its numbers as labels). Each value must lie on a grid line (`xLines`, `yLines`), since Mafs writes a
	 * number only where it draws a line. Unset, the grid decides (labelLayout's gridNumbers); either way struck numbers
	 * are left out.
	 */
	numbered?: { x: readonly number[]; y: readonly number[] };
}

export interface PlaneDrawing {
	plane: PlaneView;
	/** Bottom to top, in drawing order. */
	marks: readonly Mark[];
	/**
	 * True for a label that may be left out when no spot is clear. A required label that can't be placed cleanly is
	 * kept with its collisions listed, so a plane of an untested width never crashes; each setup's pinned states fail
	 * on any collision or dropped label.
	 */
	optionalLabel(mark: Mark): boolean;
	/** Set where words on the board repeat every label, the required ones too: one wider than the plane is then left out instead of throwing. */
	wordsRepeatLabels?: true;
}

export type FloatCurveMark = Extract<Mark, { kind: 'float-curve' }>;
export type AreaMark = Extract<Mark, { kind: 'area' }>;

/** Samples per curve piece where a curve is drawn or tested as a polyline (the area's top edge, a float curve). */
export const PIECE_SAMPLES = 96;
/** Half a top tick's length, in base px, each side of the axis. */
export const TICK_HALF_LENGTH = 5;

/**
 * log_b(value): the one transform a log plane's marks, gridlines and labels use. Bases 2 and 10 take Math.log2 and
 * Math.log10, which are exact on their powers (Math.log(1000) / Math.log(10) is 2.9999999999999996).
 */
export function logY(value: number, base: number): number {
	if (!(value > 0)) throw new Error(`planeModel.logY: ${value} has no logarithm`);
	if (!(base > 0) || base === 1) throw new Error(`planeModel.logY: base ${base} is not a logarithm base`);
	if (base === 2) return Math.log2(value);
	if (base === 10) return Math.log10(value);
	if (base === Math.E) return Math.log(value);
	return Math.log(value) / Math.log(base);
}

/** The y a float curve's mark plots at x: its value or slope, through log_b on a log plane. The mark names or carries the curve. */
export function floatCurveY(mark: FloatCurveMark, yScale: YScale): (x: number) => number {
	const f = typeof mark.curve === 'string' ? floatCurveOf(mark.curve) : mark.curve;
	const y = mark.of === 'value' ? f.value : f.slope;
	if (yScale.kind === 'linear') return y;
	return (x) => logY(y(x), yScale.base);
}

/** The base of each log curve, which leaves the view through an asymptote at x = 0. */
const LOG_BASES: Partial<Readonly<Record<AnyFloatCurveId, number>>> = { log2: 2, log10: 10, log: Math.E };

/**
 * The stretch of x a float curve is drawn over: its mark's domain, except that a log curve starts where it has just
 * left the view, so the asymptote leaves the edge as a steep line and is never sampled at or below 0. log_b x starts
 * at b^(y_min − 1), a unit below the bottom edge; its slope 1/(x ln b) at 1/((y_max + 1) ln b), a unit above the top.
 * A mark that carries its function gives the exact domain to draw.
 */
export function drawnDomain(mark: FloatCurveMark, view: View): Vec {
	const base = typeof mark.curve === 'string' ? LOG_BASES[mark.curve] : undefined;
	if (base === undefined) return mark.domain;
	const { y } = viewNumbers(view);
	const start = mark.of === 'value' ? base ** (y[0] - 1) : 1 / ((y[1] + 1) * Math.log(base));
	return [Math.max(mark.domain[0], start), mark.domain[1]];
}

/** Points along a function over [from, to], PIECE_SAMPLES steps, ends included. */
function sampled(y: (x: number) => number, [from, to]: Vec): Vec[] {
	return Array.from({ length: PIECE_SAMPLES + 1 }, (_, index) => {
		const x = from + ((to - from) * index) / PIECE_SAMPLES;
		return [x, y(x)] as Vec;
	});
}

/** A float curve as a polyline over its drawn domain, for the label layout. */
export function floatCurvePoints(mark: FloatCurveMark, plane: PlaneView): Vec[] {
	return sampled(floatCurveY(mark, plane.yScale), drawnDomain(mark, plane.view));
}

/** The area's top edge, left to right: each piece of the curve sampled over its stretch. */
export function areaTopEdge(mark: AreaMark): Vec[] {
	return mark.pieces.flatMap((piece) => sampled(pieceCurve(piece.coefficients), piece.domain));
}

/** The area's outline as a closed polygon: from the axis up its left side, along the top edge, and back along y = 0. */
export function areaOutline(mark: AreaMark): Vec[] {
	const top = areaTopEdge(mark);
	if (top.length === 0) throw new Error('planeModel.areaOutline: an area needs at least one piece');
	const left = top[0][0];
	const right = top[top.length - 1][0];
	return [[left, 0], ...top, [right, 0], [left, 0]];
}

/** A strip's outline as a closed polyline, corner to corner. */
export function stripOutline(mark: Extract<Mark, { kind: 'strip' }>): Vec[] {
	const [x0, y0] = mark.from;
	const [x1, y1] = mark.to;
	return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
}

/** A top tick's ends: TICK_HALF_LENGTH base px below and above its point, on a plane laid out at `planeSize`. */
export function tickEnds(mark: Extract<Mark, { kind: 'top-tick' }>, view: View, planeSize: number): readonly [Vec, Vec] {
	const { y } = viewNumbers(view);
	const half = TICK_HALF_LENGTH * ((y[1] - y[0]) / planeSize);
	return [
		[mark.at[0], mark.at[1] - half],
		[mark.at[0], mark.at[1] + half],
	];
}

/** The y a gridline label sits at: its value through the plane's log scale. Throws on a linear plane. */
export function gridlineY(value: number, yScale: YScale): number {
	if (yScale.kind !== 'log') throw new Error(`planeModel: the gridline label ${value} needs a log scale`);
	return logY(value, yScale.base);
}

/** The gridline-label marks for a log plane's labeled gridlines, in order, in the axes' color. */
export function gridlineLabelMarks(plane: PlaneView): readonly Mark[] {
	const { yScale } = plane;
	if (yScale.kind !== 'log') throw new Error('planeModel.gridlineLabelMarks: the plane needs a log scale');
	return yScale.labeled.map((y) => ({ kind: 'gridline-label' as const, y, color: 'axis' as const, lineStyle: 'solid' as const, weight: WEIGHTS.dot }));
}

/** The x where a plane's y-axis is drawn: x = 0 when the view holds it, else the view's nearer edge. */
export function yAxisX(view: View): number {
	const low = toNumber(view.x[0]);
	const high = toNumber(view.x[1]);
	return Math.min(Math.max(0, low), high);
}

/** The axis names at the ends of their axes, where the plane names them; the horizontal one above its axis unless `xSide` says below. */
export function axisNameMarks(plane: PlaneView, xSide: 'n' | 's' = 'n'): Mark[] {
	if (!plane.axisNames) return [];
	const right = toNumber(plane.view.x[1]);
	const top = toNumber(plane.view.y[1]);
	const axisX = yAxisX(plane.view);
	return [
		{ kind: 'axis-name', at: [right, 0], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: markLabel(plane.axisNames.x, [right, 0], xSide) },
		{ kind: 'axis-name', at: [axisX, top], color: 'ink', lineStyle: 'solid', weight: WEIGHTS.dot, label: markLabel(plane.axisNames.y, [axisX, top], 'e') },
	];
}
