// Where the count mode's columns and marks sit, as plain data for ColumnChart (decision 0027). Pure, so
// scripts/check-boards.mjs checks the positions.
import { toNumber } from '../boardMath.ts';
import { markLabel } from './chanceNumbers.ts';
import type { ColumnsClass } from './chartClasses.ts';
import type { ChartColumn, ChartGridline, ChartMarks, ChartTick } from './chartTypes.ts';
import { across, columnHeight } from './columnAxis.ts';
import { chanceNumber, columnsClassOf } from './countSetups.ts';
import { chartCovered, countModelOf, countSetupOf, visibleGhost, type CountState } from './countState.ts';
import { columnCenter, columnsOf, tickPlan } from './supportAxis.ts';

export interface CountChart {
	columns: ChartColumn[];
	ticks: ChartTick[];
	gridlines: ChartGridline[];
	marks: ChartMarks;
	columnsClass: ColumnsClass;
}

/** μ, σ and the earlier σ, placed over the value columns; a label near an edge stays inside the chart. */
function marksOf(state: CountState): ChartMarks {
	const { axis, mean: marksMean } = countSetupOf(state);
	if (!marksMean) return {};
	const { mean, variance } = countModelOf(state);
	const center = toNumber(mean);
	const lastColumn = axis.first + columnsOf(axis) - 1;
	const at = (value: number) => across(value, axis.first, lastColumn);
	const span = (sigma: number) => ({ from: at(center - sigma), to: at(center + sigma) });
	const ghost = visibleGhost(state);
	return {
		mu: { x: at(center), label: markLabel('mu', mean) },
		sigma: state.spreadShown ? { ...span(Math.sqrt(toNumber(variance))), label: markLabel('sigma', variance) } : null,
		ghost: ghost ? { ...span(Math.sqrt(toNumber(ghost.variance))), label: markLabel('ghost', ghost.variance) } : null,
		placement: 'clamped',
	};
}

/** Empty while the gate covers the chart: nothing of it may reach the page. */
export function countChart(state: CountState): CountChart {
	const { axis, yMax, gridlines } = countSetupOf(state);
	if (chartCovered(state)) return { columns: [], ticks: [], gridlines: [], marks: {}, columnsClass: columnsClassOf(axis) };
	const { bars, lump } = countModelOf(state);
	const top = toNumber(yMax);
	const width = 100 / columnsOf(axis);
	const column = (key: string, center: number, probability: number, look: boolean): ChartColumn => ({
		key,
		left: center - width / 2,
		width,
		height: columnHeight(probability, top),
		nonzero: probability > 0,
		look,
	});
	const columns = bars.map((chance, index) => {
		const value = axis.first + index;
		return column(String(value), columnCenter(axis, value), chanceNumber(chance), value === state.read);
	});
	if (axis.lump && lump) columns.push({ ...column('lump', columnCenter(axis, 'lump'), chanceNumber(lump), state.read === axis.lump.from), lump: true });
	return {
		columns,
		ticks: tickPlan(axis),
		gridlines: gridlines.map((grid) => ({ y: columnHeight(toNumber(grid.value), top), label: grid.label, solid: grid.solid })),
		marks: marksOf(state),
		columnsClass: columnsClassOf(axis),
	};
}
