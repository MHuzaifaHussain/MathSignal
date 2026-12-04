// The "already missed" view (decision 0027, spec Architecture `missedView.ts`): with r tries already missed, the
// first r columns can't happen and draw as dotted outlines at their starting heights. Only once revealed do the rest
// take the conditional heights P(k | T > r) = P(k − r), the starting chart shifted r columns right, which the
// starting outline then traces. Mode-neutral: 0028's "Minutes already waited" feeds it stretches instead of rolls.
// Heights never divide: a conditional column copies the starting column r places before it.

export interface MissedColumn {
	value: number | 'lump';
	/** Percent of the plot, as `ChartColumn.height`. */
	height: number;
	impossible?: true;
	/** The starting height an impossible column outlines; set only with `impossible`. */
	outlineHeight?: number;
}

export interface OutlineColumn {
	value: number | 'lump';
	height: number;
}

/** Throws unless the columns are consecutive whole values with at most a lump, last, and r leaves a value column. */
function assertMissed(start: readonly MissedColumn[], r: number): number {
	const values = start.filter((column) => column.value !== 'lump');
	const lumps = start.length - values.length;
	if (lumps > 1 || (lumps === 1 && start[start.length - 1].value !== 'lump')) throw new Error('missedView: the lump must be the one last column');
	values.forEach((column, index) => {
		if (column.impossible || column.outlineHeight !== undefined) throw new Error(`missedView: the starting column ${String(column.value)} is already impossible`);
		if (!Number.isInteger(column.value) || (index > 0 && column.value !== (values[index - 1].value as number) + 1)) {
			throw new Error(`missedView: the starting values must be consecutive whole numbers, got ${values.map((c) => String(c.value)).join(', ')}`);
		}
	});
	if (!Number.isInteger(r) || r < 0 || r >= values.length) throw new Error(`missedView: ${r} tries missed is not 0 to ${values.length - 1}`);
	return values.length;
}

/**
 * The starting chart moved r columns right: column i takes the starting height of column i − r, the first r take
 * nothing, and the lump gathers every starting column that moves onto or past it.
 */
function shifted(start: readonly MissedColumn[], r: number, valueColumns: number): OutlineColumn[] {
	return start.map((column, index) => {
		if (column.value !== 'lump') return { value: column.value, height: index < r ? 0 : start[index - r].height };
		const movedOn = start.slice(valueColumns - r, valueColumns).reduce((sum, moved) => sum + moved.height, 0);
		return { value: 'lump', height: movedOn + column.height };
	});
}

/** The view with r tries already missed, before or after Check reveals the conditional heights. */
export function missedView(start: readonly MissedColumn[], r: number, revealed: boolean): readonly MissedColumn[] {
	const valueColumns = assertMissed(start, r);
	if (r === 0) return start;
	const heights = revealed ? shifted(start, r, valueColumns) : start;
	return start.map((column, index) =>
		index < r ? { value: column.value, height: 0, impossible: true, outlineHeight: column.height } : { value: column.value, height: heights[index].height },
	);
}

/** The dashed outline after reveal: the starting chart shifted r columns right, the lump included. */
export function startingOutline(start: readonly MissedColumn[], r: number): readonly OutlineColumn[] {
	return shifted(start, r, assertMissed(start, r));
}
