// Where the sums mode's columns sit and how its squares are marked, as plain data for ColumnChart and PairGrid (decision
// 0027). Pure, so scripts/check-boards.mjs checks the positions and what a covered board gives away.
import { toNumber } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import type { ChartColumn, ChartGridline, ChartMarks, ChartTick } from './chartTypes.ts';
import { columnHeight } from './columnAxis.ts';
import { PAIRINGS, totals, type DicePair } from './pairings.ts';
import { squareLine } from './sumDescribe.ts';
import { chartCovered, pairingOf, sumSetupOf, type SumState } from './sumState.ts';
import { columnCenter, columnsOf, tickPlan } from './supportAxis.ts';

export interface GridCell {
	id: string;
	line: SpokenLine;
	/** Marks the read total's squares. Absent on a neutral one. */
	className?: 'is-look';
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
	const isRead = !chartCovered(state) && pair.weight > 0 && pair.total === state.read;
	return isRead ? { ...cell, className: 'is-look' } : cell;
}

function gridOf(state: SumState): GridRow[] {
	const pairs = PAIRINGS[pairingOf(state)];
	const faces = [...new Set(pairs.map((pair) => pair.first))];
	return faces.map((face) => ({ face: String(face), cells: pairs.filter((pair) => pair.first === face).map((pair) => gridCell(state, pair)) }));
}

function columnsFor(state: SumState): ChartColumn[] {
	const { axis, yMax } = sumSetupOf(state);
	const width = 100 / columnsOf(axis);
	const chances = new Map(totals(pairingOf(state)).bars.map((bar) => [bar.value, toNumber(bar.probability)]));
	return Array.from({ length: columnsOf(axis) }, (_, index) => {
		const total = axis.first + index;
		const chance = chances.get(total) ?? 0;
		return {
			key: String(total),
			left: columnCenter(axis, total) - width / 2,
			width,
			height: columnHeight(chance, toNumber(yMax)),
			nonzero: chance > 0,
			look: total === state.read,
		};
	});
}

export function sumChart(state: SumState): SumChart {
	const grid = gridOf(state);
	if (chartCovered(state)) return { columns: [], ticks: [], gridlines: [], marks: {}, grid };
	const { axis, yMax, gridlines } = sumSetupOf(state);
	return {
		columns: columnsFor(state),
		ticks: tickPlan(axis),
		gridlines: gridlines.map((gridline) => ({ y: columnHeight(toNumber(gridline.value), toNumber(yMax)), label: gridline.label, solid: gridline.solid })),
		marks: {},
		grid,
	};
}
