// What a DistributionCurve chart draws, as plain data for ColumnChart, CurveOverlay and CurveMarks (decision 0035).
// Every x goes through curveAxis.xPercent and every height through columnAxis.columnHeight on the stage's fixed scale, or
// runningTotal.ts, so the curve, the stairs, the shaded stretch, the lump and the marks line up. Empty while the gate covers the chart. Pure, so
// scripts/check-boards.mjs checks the positions.
import { addFractions, fraction, toNumber, type Fraction } from '../boardMath.ts';
import { markLabel } from '../distributionBoard/chanceNumbers.ts';
import type { ColumnsClass } from '../distributionBoard/chartClasses.ts';
import type { ChartColumn, ChartGridline, ChartMarks, ChartTick } from '../distributionBoard/chartTypes.ts';
import { columnHeight } from '../distributionBoard/columnAxis.ts';
import type { PlotPoint } from '../distributionBoard/densityChart.ts';
import { chanceColumn, columnsOf, gridlinesOf, tickPlan } from '../distributionBoard/supportAxis.ts';
import { drawnPercent, stopsOf, xPercent, type ContinuousAxis, type DiscreteAxis } from './curveAxis.ts';
import { chartTitles } from './curveDescribe.ts';
import { valueOf } from './curveShapes.ts';
import { activePreset, asksGuess, asStairs, axisNow, chanceBack, chartCovered, curveSetupOf, minutesWaited, readingAt, scaleNow, shapeOf, toIsBeyond, visibleGhost, type CurveState } from './curveState.ts';
import { guide, ramp, rampHeight, stairs, stairsReading, type GuideLine, type GuideReading, type LumpBlock, type Stairs } from './runningTotal.ts';
import { barAt, firstReach, readingStops, runningTotalAt, type StairsModel } from './stairsModel.ts';
import { waitedView, type CurvePoint, type WaitedView } from './waitedView.ts';

/** A round mark drawn as HTML over the column area (CurveMarks), in the column area's percents. */
export interface CurveDot {
	key: string;
	x: number;
	y: number;
	/** A step's filled top or hollow bottom, the ochre dot reading a bar, the hollow ochre ring reading a curve or ramp, or the ochre dot on a curve's tallest point. */
	kind: 'closed' | 'open' | 'look' | 'ring' | 'tallest';
	/** The mark at the reading, ochre: on the stairs, the filled dot read, with a ring. */
	read: boolean;
}

/** The lines CurveOverlay draws: the curve or the stairs, the reading guide, the shaded stretch, and what a wait adds. */
export interface CurveOverlayData {
	/** The curve, or the ramp of its running total; empty where the distribution is drawn as bars or stairs. */
	curve: readonly PlotPoint[];
	stairs: Pick<Stairs, 'treads' | 'risers'> | null;
	/** The ochre line of a reading. */
	guide: GuideLine | null;
	/** The part of the curve that can't happen now, dotted; empty with no minutes waited. */
	gone: readonly PlotPoint[];
	/** The starting curve moved along, a dashed outline; only once Check has shown the chances given the wait. */
	startOutline: readonly PlotPoint[] | null;
	shaded: { outline: readonly PlotPoint[]; from: number; to: number } | null;
}

export interface CurveChart {
	/** Only the hatched "more than" column on a continuous axis: its height is its share over one slot's width. */
	columns: ChartColumn[];
	ticks: ChartTick[];
	gridlines: ChartGridline[];
	marks: ChartMarks;
	overlay: CurveOverlayData | null;
	dots: readonly CurveDot[];
	/** The columns that share the width, which cap the stairs' dots; null on a continuous axis, where no dots are neighbors. */
	pitchColumns: number | null;
	/** The hatched block that ends the stairs of a count with no last value, drawn by CurveMarks; else null. */
	lumpBlock: LumpBlock | null;
	/** A histogram's columns touch; a count's bars stand apart. */
	touching: boolean;
	columnsClass: ColumnsClass | undefined;
	unit: string;
	heightUnit?: string;
}

const drawnHeight = (height: number, yMax: number): number => drawnPercent(columnHeight(height, yMax));

/** Raw (minutes, height) points in chart percents. */
const drawnPoints = (raw: readonly CurvePoint[], axis: ContinuousAxis, yMax: number): PlotPoint[] => raw.map(([x, height]) => ({ x: xPercent(axis, x), y: drawnHeight(height, yMax) }));

/** What the chart draws of the distribution: the whole curve, or its view with minutes already waited. */
function viewOf(state: CurveState, axis: ContinuousAxis): WaitedView {
	const shape = shapeOf(state);
	const waited = minutesWaited(state);
	if (waited) return waitedView(shape, axis, waited, !asksGuess(state));
	const tail = shape.tail();
	return { gone: [], left: shape.drawPoints(axis), startOutline: null, lump: tail ? valueOf(tail) : 0 };
}

/** Whether the curve has a stretch to shade: From and To, or the first step after a wait. */
function shadesStretch(state: CurveState): boolean {
	const { controls, waits } = curveSetupOf(state);
	return controls.includes('from') || waits !== null;
}

/** The shaded stretch's ends: the first step after the wait, or From to To, which beyond the axis end stops at the end. */
function stretchEnds(state: CurveState, axis: ContinuousAxis): [number, number] {
	const waited = minutesWaited(state);
	if (waited) return [toNumber(waited), toNumber(addFractions(waited, axis.step))];
	const stops = stopsOf(axis);
	return [toNumber(stops[state.from]), toNumber(toIsBeyond(state) ? axis.to : stops[state.to])];
}

/** The shaded stretch under the drawn curve, closed on the baseline. */
function shadedOf(state: CurveState, axis: ContinuousAxis, raw: readonly CurvePoint[], drawn: readonly PlotPoint[]): CurveOverlayData['shaded'] {
	const [a, b] = stretchEnds(state, axis);
	const [left, right] = [xPercent(axis, a), xPercent(axis, b)];
	const under = drawn.filter((_, index) => raw[index][0] >= a && raw[index][0] <= b);
	return { outline: [{ x: left, y: 0 }, ...under, { x: right, y: 0 }], from: left, to: right };
}

/** The hatched "more than" column: one slot wide after the axis end, its area its share; ochre with a stretch beyond the end. */
function lumpColumn(state: CurveState, axis: ContinuousAxis, share: number, yMax: number): ChartColumn[] {
	if (!axis.lump) return [];
	const left = xPercent(axis, axis.to);
	return [{ key: 'lump', left, width: xPercent(axis, addFractions(axis.to, axis.step)) - left, height: drawnHeight(share / toNumber(axis.step), yMax), nonzero: share > 0, look: toIsBeyond(state), lump: true }];
}

/** The labeled ticks, and the lump's short label ending at the column area's right edge. */
function ticksOf(axis: ContinuousAxis): ChartTick[] {
	const ticks: ChartTick[] = axis.ticks.map(({ at, label }) => ({ key: label, x: xPercent(axis, at), label }));
	if (axis.lump) ticks.push({ key: 'lump', x: xPercent(axis, addFractions(axis.to, axis.step)), label: axis.lump.short, thin: false, keep: true, end: true });
	return ticks;
}

/** μ, σ and the earlier σ while the spread shows, each label kept inside the chart (0027 item 12). */
function marksOf(state: CurveState, axis: ContinuousAxis): ChartMarks {
	if (!state.spreadShown) return {};
	const shape = shapeOf(state);
	const [mean, variance] = [shape.mean(), shape.variance()];
	if (!mean.exact || !variance.exact) throw new Error(`curveChart: setup "${state.setupId}" marks μ and σ from exact values only`);
	const center = toNumber(mean.value);
	const span = (spread: Fraction) => {
		const sigma = Math.sqrt(toNumber(spread));
		return { from: xPercent(axis, center - sigma), to: xPercent(axis, center + sigma) };
	};
	const ghost = visibleGhost(state);
	return {
		mu: { x: xPercent(axis, mean.value), label: markLabel('mu', mean.value) },
		sigma: { ...span(variance.value), label: markLabel('sigma', variance.value) },
		ghost: ghost ? { ...span(ghost.variance), label: markLabel('ghost', ghost.variance) } : null,
		placement: 'clamped',
	};
}

type Drawing = Pick<CurveChart, 'columns' | 'ticks' | 'marks' | 'overlay' | 'dots' | 'pitchColumns' | 'lumpBlock' | 'columnsClass'>;
type CountParts = Pick<Drawing, 'columns' | 'overlay' | 'dots' | 'lumpBlock'>;

const NO_LINES: CurveOverlayData = { curve: [], stairs: null, guide: null, gone: [], startOutline: null, shaded: null };

/** The guide up from the axis to a mark at this height, or null where the mark stands on the axis. */
const guideTo = (axis: DiscreteAxis | ContinuousAxis, x: Fraction, height: number): GuideLine | null => (height > 0 ? guide(axis, { reader: 'at', x, height, onDot: true }) : null);

/** The hatched column of a count with no last value; none where every value has a bar. */
const lumpBar = (axis: DiscreteAxis, { lump }: StairsModel, top: number): ChartColumn[] => (lump ? [{ ...chanceColumn(axis.support, 'lump', toNumber(lump), false, top), lump: true }] : []);

/** The bars, with an ochre dot on the one read, or on the baseline where no bar stands, and a guide up to it. */
function barsDrawing(state: CurveState, axis: DiscreteAxis, model: StairsModel): CountParts {
	const top = toNumber(scaleNow(state).yMax);
	const x = readingAt(state);
	const chanceAt = (at: Fraction): number => toNumber(barAt(model, at)?.chance ?? fraction(0, 1));
	const { first, last } = axis.support;
	const values = Array.from({ length: last - first + 1 }, (_, index) => first + index);
	const height = drawnHeight(chanceAt(x), top);
	return {
		columns: [...values.map((value) => chanceColumn(axis.support, value, chanceAt(fraction(value, 1)), false, top)), ...lumpBar(axis, model, top)],
		overlay: { ...NO_LINES, guide: guideTo(axis, x, height) },
		dots: [{ key: 'reading', x: xPercent(axis, x), y: height, kind: 'look', read: true }],
		lumpBlock: null,
	};
}

/** Where a reading across meets the stairs: the step that first reaches the chance, or the side of the lump's block. */
function backReading(state: CurveState, model: StairsModel): GuideReading {
	const u = chanceBack(state);
	const value = firstReach(model, u);
	const stops = readingStops(model);
	return { reader: 'back', u, x: value === 'lump' ? stops[stops.length - 1] : fraction(value, 1) };
}

/** The stairs with their dots, and the reading: a guide, and an ochre ringed dot only where a value is read. */
function stairsDrawing(state: CurveState, axis: DiscreteAxis, model: StairsModel): CountParts {
	const drawn = stairs(model, axis);
	const x = readingAt(state);
	const reading = state.reader === 'back' ? backReading(state, model) : stairsReading(drawn, x, runningTotalAt(model, x));
	return {
		columns: [],
		overlay: { ...NO_LINES, stairs: { treads: drawn.treads, risers: drawn.risers }, guide: guide(axis, reading) },
		dots: drawn.dots.map(({ kind, value, x: left, y }) => ({ key: `${kind}-${value}`, x: left, y, kind, read: state.reader === 'at' && kind === 'closed' && value === toNumber(x) })),
		lumpBlock: drawn.lump,
	};
}

/** The label-thinning queries of 0027's 16-column axis; the coins' 11 columns need none. */
const COLUMNS_CLASSES: Readonly<Partial<Record<number, ColumnsClass>>> = { 16: 'is-c16' };

function countDrawing(state: CurveState, axis: DiscreteAxis): Drawing {
	const { model } = asStairs(activePreset(state));
	const drawing = state.stage === 'running' ? stairsDrawing(state, axis, model) : barsDrawing(state, axis, model);
	const columns = columnsOf(axis.support);
	return { ...drawing, ticks: tickPlan(axis.support), marks: {}, pitchColumns: columns, columnsClass: COLUMNS_CLASSES[columns] };
}

/** A curve or a ramp alone, with no mark on it. */
const plainDrawing = (state: CurveState, axis: ContinuousAxis, curve: readonly PlotPoint[]): Drawing => ({
	columns: [],
	ticks: ticksOf(axis),
	marks: marksOf(state, axis),
	overlay: { ...NO_LINES, curve },
	dots: [],
	pitchColumns: null,
	lumpBlock: null,
	columnsClass: undefined,
});

/** A curve with an ochre dot on its tallest point; a flat curve has none to mark. */
function tallestDrawing(state: CurveState, axis: ContinuousAxis, curve: readonly PlotPoint[], top: number): Drawing {
	const peak = shapeOf(state).peak();
	const dots: CurveDot[] = peak ? [{ key: 'tallest', x: xPercent(axis, peak.at), y: drawnHeight(valueOf(peak.height), top), kind: 'tallest', read: false }] : [];
	return { ...plainDrawing(state, axis, curve), dots };
}

/** A curve or a ramp with the reading on it: the guide and a ring, which has no neighbor to clear. */
function readDrawing(state: CurveState, axis: ContinuousAxis, line: readonly PlotPoint[], heightAt: (x: Fraction) => number): Drawing {
	const x = readingAt(state);
	const height = heightAt(x);
	return {
		...plainDrawing(state, axis, line),
		overlay: { ...NO_LINES, curve: line, guide: guideTo(axis, x, height) },
		dots: [{ key: 'reading', x: xPercent(axis, x), y: height, kind: 'ring', read: true }],
	};
}

function curveDrawing(state: CurveState, axis: ContinuousAxis): Drawing {
	const shape = shapeOf(state);
	if (state.stage === 'running') return readDrawing(state, axis, ramp(shape, axis), (x) => rampHeight(shape, x));
	const top = toNumber(scaleNow(state).yMax);
	const view = viewOf(state, axis);
	const curve = drawnPoints(view.left, axis, top);
	// A curve has one ochre mark: the tallest point where flips move it, else its shaded stretch, else the reading.
	if (curveSetupOf(state).flips !== null) return tallestDrawing(state, axis, curve, top);
	if (!shadesStretch(state)) return readDrawing(state, axis, curve, (x) => drawnHeight(valueOf(shape.heightAt(x)), top));
	return {
		columns: lumpColumn(state, axis, view.lump, top),
		ticks: ticksOf(axis),
		marks: marksOf(state, axis),
		overlay: {
			...NO_LINES,
			curve,
			gone: drawnPoints(view.gone, axis, top),
			startOutline: view.startOutline && drawnPoints(view.startOutline, axis, top),
			shaded: shadedOf(state, axis, view.left, curve),
		},
		dots: [],
		pitchColumns: null,
		lumpBlock: null,
		columnsClass: undefined,
	};
}

export function curveChart(state: CurveState): CurveChart {
	const titles = chartTitles(state);
	const axis = axisNow(state);
	const shared = { touching: axis.kind === 'continuous', ...titles };
	if (chartCovered(state)) return { columns: [], ticks: [], gridlines: [], marks: {}, overlay: null, dots: [], pitchColumns: null, lumpBlock: null, columnsClass: undefined, ...shared };
	const { yMax, gridlines } = scaleNow(state);
	return { ...(axis.kind === 'discrete' ? countDrawing(state, axis) : curveDrawing(state, axis)), gridlines: gridlinesOf(gridlines, toNumber(yMax)), ...shared };
}
