// Where the count mode's columns and marks sit, as plain data for ColumnChart (decision 0027). Pure, so
// scripts/check-boards.mjs checks the positions.
import { toNumber } from '../boardMath.ts';
import { markLabel } from './chanceNumbers.ts';
import type { ColumnsClass } from './chartClasses.ts';
import type { ChartColumn, ChartGridline, ChartMarks, ChartTick } from './chartTypes.ts';
import { across, columnHeight } from './columnAxis.ts';
import { chanceNumber, columnsClassOf } from './countSetups.ts';
import { chartCovered, countModelOf, countSetupOf, overlayOf, spreadVisible, visibleGhost, type CountState } from './countState.ts';
import type { OutlineStep } from './outlinePath.ts';
import { missedView, startingOutline, type MissedColumn } from './missedView.ts';
import { chanceColumn, columnsOf, gridlinesOf, tickPlan } from './supportAxis.ts';

export interface CountChart {
	columns: ChartColumn[];
	ticks: ChartTick[];
	gridlines: ChartGridline[];
	marks: ChartMarks;
	/** A second distribution drawn as a dashed skyline, one step over each column. */
	outline: readonly OutlineStep[] | null;
	columnsClass: ColumnsClass;
}

/** μ, σ and the earlier σ, placed over the value columns; a label near an edge stays inside the chart. */
function marksOf(state: CountState): ChartMarks {
	const { axis, mean: marksMean } = countSetupOf(state);
	// After misses μ + σ would run past the last column, so no mark is drawn then.
	if (!marksMean || state.missed > 0) return {};
	const { mean, variance } = countModelOf(state);
	const center = toNumber(mean);
	const lastColumn = axis.first + columnsOf(axis) - 1;
	const at = (value: number) => across(value, axis.first, lastColumn);
	const span = (sigma: number) => ({ from: at(center - sigma), to: at(center + sigma) });
	const ghost = visibleGhost(state);
	return {
		mu: { x: at(center), label: markLabel('mu', mean) },
		sigma: spreadVisible(state) ? { ...span(Math.sqrt(toNumber(variance))), label: markLabel('sigma', variance) } : null,
		ghost: ghost ? { ...span(Math.sqrt(toNumber(ghost.variance))), label: markLabel('ghost', ghost.variance) } : null,
		placement: 'clamped',
	};
}

/**
 * The chart after r tries missed: the missed rolls as dotted outlines at their starting heights; once Check has passed,
 * the rest at the chances given the misses, under the starting chart moved r columns right as a dashed outline.
 */
function afterMisses(start: readonly ChartColumn[], first: number, r: number, revealed: boolean): { columns: ChartColumn[]; outline: OutlineStep[] | null } {
	// The columns run from the axis's first value, one per value, the lump last.
	const startColumns = start.map((column, index): MissedColumn => ({ value: column.lump ? 'lump' : first + index, height: column.height }));
	const view = missedView(startColumns, r, revealed);
	const columns = start.map((column, index) => {
		const { height, impossible, outlineHeight } = view[index];
		return impossible ? { ...column, height, nonzero: false, impossible, outlineHeight } : { ...column, height, nonzero: height > 0 };
	});
	if (!revealed || r === 0) return { columns, outline: null };
	const shifted = startingOutline(startColumns, r);
	return { columns, outline: shifted.map((step, index) => ({ left: start[index].left, width: start[index].width, height: step.height })) };
}

/** Empty while the gate covers the chart: nothing of it may reach the page. */
export function countChart(state: CountState): CountChart {
	const { axis, missed, overlay, yMax, gridlines } = countSetupOf(state);
	if (chartCovered(state)) return { columns: [], ticks: [], gridlines: [], marks: {}, outline: null, columnsClass: columnsClassOf(axis) };
	const { bars, lump } = countModelOf(state);
	const top = toNumber(yMax);
	const columns = bars.map((chance, index) => {
		const value = axis.first + index;
		return chanceColumn(axis, value, chanceNumber(chance), value === state.read, top);
	});
	const drawing = {
		ticks: tickPlan(axis),
		gridlines: gridlinesOf(gridlines, top),
		marks: marksOf(state),
		columnsClass: columnsClassOf(axis),
	};
	if (axis.lump && lump) columns.push({ ...chanceColumn(axis, 'lump', chanceNumber(lump), state.read === axis.lump.from, top), lump: true });
	if (missed) return { ...drawing, ...afterMisses(columns, axis.first, state.missed, state.checked) };
	const outline = overlay && state.checked ? overlayOf(state).chances.map((chance, index) => ({ left: columns[index].left, width: columns[index].width, height: columnHeight(chanceNumber(chance), top) })) : null;
	return {
		...drawing,
		columns,
		outline,
	};
}
