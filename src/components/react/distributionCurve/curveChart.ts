// What a DistributionCurve chart draws, as plain data for ColumnChart, CurveOverlay and CurveMarks (decision 0035).
// Every x goes through curveAxis.xPercent and every height through columnAxis.columnHeight on the setup's fixed scale,
// so the curve, the shaded stretch, the lump and the marks line up. Empty while the gate covers the chart. Pure, so
// scripts/check-boards.mjs checks the positions.
import { addFractions, toNumber, type Fraction } from '../boardMath.ts';
import { markLabel } from '../distributionBoard/chanceNumbers.ts';
import type { ColumnsClass } from '../distributionBoard/chartClasses.ts';
import type { ChartColumn, ChartGridline, ChartMarks, ChartTick } from '../distributionBoard/chartTypes.ts';
import { columnHeight } from '../distributionBoard/columnAxis.ts';
import type { PlotPoint } from '../distributionBoard/densityChart.ts';
import { gridlinesOf } from '../distributionBoard/supportAxis.ts';
import { stopsOf, xPercent, type ContinuousAxis } from './curveAxis.ts';
import { chartTitles } from './curveDescribe.ts';
import { valueOf } from './curveShapes.ts';
import { asksGuess, chartCovered, curveSetupOf, minutesWaited, shapeOf, toIsBeyond, visibleGhost, type CurveState } from './curveState.ts';
import { waitedView, type CurvePoint, type WaitedView } from './waitedView.ts';

/** A round mark drawn as HTML over the column area (CurveMarks), in the column area's percents. */
export interface CurveDot {
	key: string;
	x: number;
	y: number;
}

/** The lines CurveOverlay draws: the curve, the shaded stretch with its two edges, and what a wait adds. */
export interface CurveOverlayData {
	curve: readonly PlotPoint[];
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
	columnsClass: ColumnsClass | undefined;
	unit: string;
	heightUnit: string;
}

function continuousAxisOf(state: CurveState): ContinuousAxis {
	const { axis } = curveSetupOf(state);
	if (axis.kind !== 'continuous') throw new Error(`curveChart: setup "${state.setupId}" draws its curve over a continuous axis`);
	return axis;
}

/**
 * Drawn heights keep 10 decimals of a percent. Math.exp may differ in its last digit between Node and the reader's
 * browser, and an unrounded height would then not match the server's markup at hydration.
 */
const HEIGHT_PRECISION = 1e10;
const drawnHeight = (height: number, yMax: number): number => Math.round(columnHeight(height, yMax) * HEIGHT_PRECISION) / HEIGHT_PRECISION;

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

export function curveChart(state: CurveState): CurveChart {
	const titles = chartTitles(state);
	if (chartCovered(state)) return { columns: [], ticks: [], gridlines: [], marks: {}, overlay: null, dots: [], columnsClass: undefined, ...titles };
	const { yMax, gridlines } = curveSetupOf(state);
	const axis = continuousAxisOf(state);
	const top = toNumber(yMax);
	const view = viewOf(state, axis);
	const curve = drawnPoints(view.left, axis, top);
	return {
		columns: lumpColumn(state, axis, view.lump, top),
		ticks: ticksOf(axis),
		gridlines: gridlinesOf(gridlines, top),
		marks: marksOf(state, axis),
		overlay: {
			curve,
			gone: drawnPoints(view.gone, axis, top),
			startOutline: view.startOutline && drawnPoints(view.startOutline, axis, top),
			shaded: shadedOf(state, axis, view.left, curve),
		},
		dots: [],
		columnsClass: undefined,
		...titles,
	};
}
