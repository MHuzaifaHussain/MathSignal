// Where the sums mode's columns sit and how its squares are marked, as plain data for ColumnChart and PairGrid (decision
// 0027). Pure, so scripts/check-boards.mjs checks the positions and what a covered board gives away.
import { toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { markLabel } from './chanceNumbers.ts';
import type { ChartColumn, ChartGridline, ChartMarks, ChartTick } from './chartTypes.ts';
import { across, columnHeight } from './columnAxis.ts';
import { PAIRINGS, pairMoments, totals, type DicePair } from './pairings.ts';
import { squareLine } from './sumDescribe.ts';
import { chartCovered, marksUncovered, sumSetupOf, visibleGhost, type SumState } from './sumState.ts';
import { columnCenter, columnsOf, tickPlan } from './supportAxis.ts';

export interface GridCell {
	id: string;
	line: SpokenLine;
	/** Marks the read total's squares, and the ones the pairing rules out. Absent on a neutral one. */
	className?: 'is-look' | 'is-impossible';
}

/** One value of the first die and its six squares. */
export interface GridRow {
	face: string;
	cells: readonly GridCell[];
}

export interface SumChart {
	columns: readonly ChartColumn[];
	ticks: readonly ChartTick[];
	gridlines: readonly ChartGridline[];
	marks: ChartMarks;
	grid: readonly GridRow[];
}

function gridCell(state: SumState, pair: DicePair): GridCell {
	const cell: GridCell = { id: pair.id, line: squareLine(pair) };
	if (pair.weight === 0) return { ...cell, className: 'is-impossible' };
	return !chartCovered(state) && pair.total === state.read ? { ...cell, className: 'is-look' } : cell;
}

function gridOf(state: SumState): GridRow[] {
	const pairs = PAIRINGS[state.pairing];
	const faces = [...new Set(pairs.map((pair) => pair.first))];
	return faces.map((face) => ({ face: String(face), cells: pairs.filter((pair) => pair.first === face).map((pair) => gridCell(state, pair)) }));
}

function columnsFor(state: SumState): ChartColumn[] {
	const { axis, yMax } = sumSetupOf(state);
	const width = 100 / columnsOf(axis);
	const chances = new Map(totals(state.pairing).bars.map((bar) => [bar.value, toNumber(bar.probability)]));
	return Array.from({ length: columnsOf(axis) }, (_, index) => {
		const total = axis.first + index;
		const chance = chances.get(total) ?? 0;
		const look = total === state.read;
		const column: ChartColumn = {
			key: String(total),
			left: columnCenter(axis, total) - width / 2,
			width,
			height: columnHeight(chance, toNumber(yMax)),
			nonzero: chance > 0,
			look,
		};
		// A total no pair reaches has no squares to mark, so its column is a dotted stub: the read stays visible.
		return look && chance === 0 ? { ...column, impossible: true, outlineHeight: 0 } : column;
	});
}

/** μ, σ and the earlier σ over the columns. A σ of 0 (Mirror) has no width, so it isn't drawn; the readouts give it. */
function marksOf(state: SumState): ChartMarks {
	if (!marksUncovered(state)) return {};
	const { first, last } = sumSetupOf(state).axis;
	const { meanTotal, varianceTotal } = pairMoments(state.pairing);
	const center = toNumber(meanTotal);
	const at = (value: number) => across(value, first, last);
	const span = (kind: 'sigma' | 'ghost', variance: Fraction) => {
		const sigma = Math.sqrt(toNumber(variance));
		return sigma > 0 ? { from: at(center - sigma), to: at(center + sigma), label: markLabel(kind, variance) } : null;
	};
	const ghost = visibleGhost(state);
	return {
		mu: { x: at(center), label: markLabel('mu', meanTotal) },
		sigma: state.spreadShown ? span('sigma', varianceTotal) : null,
		ghost: ghost ? span('ghost', pairMoments(ghost).varianceTotal) : null,
		placement: 'clamped',
	};
}

export function sumChart(state: SumState): SumChart {
	const grid = gridOf(state);
	if (chartCovered(state)) return { columns: [], ticks: [], gridlines: [], marks: {}, grid };
	const { axis, yMax, gridlines } = sumSetupOf(state);
	return {
		columns: columnsFor(state),
		ticks: tickPlan(axis),
		gridlines: gridlines.map((gridline) => ({ y: columnHeight(toNumber(gridline.value), toNumber(yMax)), label: gridline.label, solid: gridline.solid })),
		marks: marksOf(state),
		grid,
	};
}
