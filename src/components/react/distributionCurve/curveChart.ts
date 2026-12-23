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
import { valueOf, type CurveShape } from './curveShapes.ts';
import { chartCovered, curveSetupOf, shapeOf, toIsBeyond, visibleGhost, type CurveState } from './curveState.ts';

/** A round mark drawn as HTML over the column area (CurveMarks), in the column area's percents. */
export interface CurveDot {
	key: string;
	x: number;
	y: number;
}

/** The lines CurveOverlay draws: the curve, and the shaded stretch with its two edges. */
export interface CurveOverlayData {
	curve: readonly PlotPoint[];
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

/** The curve's points, raw (minutes, height) and in chart percents, one list each, in step. */
function curveOf(shape: CurveShape, axis: ContinuousAxis, yMax: number): { raw: [number, number][]; drawn: PlotPoint[] } {
	const raw = shape.drawPoints(axis);
	return { raw, drawn: raw.map(([x, height]) => ({ x: xPercent(axis, x), y: columnHeight(height, yMax) })) };
}

/** The stretch from From to To under the drawn curve, closed on the baseline; beyond the axis end it stops at the end. */
function shadedOf(state: CurveState, axis: ContinuousAxis, curve: { raw: [number, number][]; drawn: PlotPoint[] }): CurveOverlayData['shaded'] {
	const stops = stopsOf(axis);
	const [a, b] = [toNumber(stops[state.from]), toNumber(toIsBeyond(state) ? axis.to : stops[state.to])];
	const [left, right] = [xPercent(axis, a), xPercent(axis, b)];
	const under = curve.drawn.filter((_, index) => curve.raw[index][0] >= a && curve.raw[index][0] <= b);
	return { outline: [{ x: left, y: 0 }, ...under, { x: right, y: 0 }], from: left, to: right };
}

/** The hatched "more than" column: one slot wide after the axis end, its area its share; ochre with a stretch beyond the end. */
function lumpColumn(state: CurveState, axis: ContinuousAxis, yMax: number): ChartColumn[] {
	const tail = shapeOf(state).tail();
	if (!axis.lump || !tail) return [];
	const share = valueOf(tail);
	const left = xPercent(axis, axis.to);
	return [{ key: 'lump', left, width: xPercent(axis, addFractions(axis.to, axis.step)) - left, height: columnHeight(share / toNumber(axis.step), yMax), nonzero: share > 0, look: toIsBeyond(state), lump: true }];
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
	const curve = curveOf(shapeOf(state), axis, top);
	return {
		columns: lumpColumn(state, axis, top),
		ticks: ticksOf(axis),
		gridlines: gridlinesOf(gridlines, top),
		marks: marksOf(state, axis),
		overlay: { curve: curve.drawn, shaded: shadedOf(state, axis, curve) },
		dots: [],
		columnsClass: undefined,
		...titles,
	};
}
