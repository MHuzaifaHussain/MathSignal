// The classes, heights and `hidden` values ColumnChart draws with (decision 0027). Pure, because scripts/check-boards.mjs
// can't import TSX; with none of the count and sums modes' fields set, each returns what the published charts render.
import type { ChartColumn, ChartTick } from './chartTypes.ts';

/** Which thinning and near-lump queries a chart of 13, 16 or 17 columns uses; the 11-column charts need none. */
export type ColumnsClass = 'is-c13' | 'is-c16' | 'is-c17';

const joinClasses = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(' ');

export function chartClassName(touching: boolean, columnsClass?: ColumnsClass): string {
	return joinClasses('ms-cols', touching && 'is-touching', columnsClass);
}

export function columnClassName(column: ChartColumn): string {
	return joinClasses('ms-cols-column', column.look && 'is-look', column.lump && 'is-lump', column.impossible && 'is-impossible');
}

/** A column that can't happen still draws, as a dotted outline. */
export function columnHidden(column: ChartColumn): boolean {
	return !column.nonzero && !column.impossible;
}

/**
 * The height a column is drawn at, in percent of the plot: an impossible column stands at its outline's height, or at the
 * stub when it has none. (columnAxis.columnHeight turns a chance into a height; this reads a column already built.)
 */
export function drawnColumnHeight(column: ChartColumn): number {
	return column.impossible ? (column.outlineHeight ?? 0) : column.height;
}

/**
 * The columns drawn under the chart's overlay, and the one drawn over it: the read column that can't happen, either a
 * zero-chance stub at the baseline or a missed roll's dotted outline at its starting height. The dashed outline runs
 * along the baseline under both, and its casing would cut their dotted ochre edges, the board's one ochre element. A
 * published chart has no impossible column, so nothing moves there.
 */
export function columnLayers(columns: readonly ChartColumn[]): { under: ChartColumn[]; over: ChartColumn[] } {
	const readImpossible = (column: ChartColumn) => Boolean(column.look && column.impossible);
	return { under: columns.filter((column) => !readImpossible(column)), over: columns.filter(readImpossible) };
}

const NEAR_LUMP_CLASSES = { 1: 'is-near-lump', 2: 'is-near-lump-2' } as const;

export function tickClassName(tick: ChartTick): string {
	return joinClasses('ms-cols-tick', tick.thin && !tick.keep && 'is-thin', tick.nearLump && NEAR_LUMP_CLASSES[tick.nearLump], tick.end && 'is-end', tick.clamped && 'is-clamped', tick.nearEdge && 'is-near-edge');
}
