// The plain data the family and density modes (decision 0018) and the count and sums modes (decision 0027, with the
// lump, impossible, nearLump, end and placement fields) hand to ColumnChart. Types only, so the pure modules never import
// a React component.

/** One drawn column. Positions are percents of the column area, worked out by the mode (columnAxis or the ruler). */
export interface ChartColumn {
	key: string;
	/** Left edge and width across the column area, in percent. */
	left: number;
	width: number;
	/** Height as a percent of the plot; any nonzero chance draws at least the 2 px stub (MIN_VISIBLE_PX). */
	height: number;
	nonzero: boolean;
	/** The board's one ochre "look here" column. */
	look?: boolean;
	/** The "K or more" column, hatched because it gathers every value from K on. */
	lump?: true;
	/** A value that can't happen: a dotted outline with no fill, drawn even at no height. */
	impossible?: true;
	/** Percent of the plot, as `height`; set only with `impossible`. */
	outlineHeight?: number;
}

export interface ChartTick {
	key: string;
	/** Across the column area, in percent. */
	x: number;
	/** Empty for an unlabeled tick mark. */
	label: string;
	/** Labeled only where the columns are wide enough (every second value on a narrow chart). */
	thin?: boolean;
	/** Never thinned: the "K or more" label. */
	keep?: true;
	/** Hidden on the narrowest charts, where it would touch the "K or more" label: 1 is next to it, 2 the one before. */
	nearLump?: 1 | 2;
	/** Ends at the column area's right edge instead of centering on `x`. */
	end?: true;
	/** Centers on `x` until the label's model width would pass an edge of the column area, then stops at that edge. */
	clamped?: true;
	/** Hidden on the narrowest charts, where it would touch the clamped last label (an axis with no lump). */
	nearEdge?: true;
}

export interface ChartGridline {
	/** Height as a percent of the plot. */
	y: number;
	label: string;
	solid: boolean;
}

export interface ChartMarks {
	mu?: { x: number; label: string } | null;
	sigma?: { from: number; to: number; label: string } | null;
	ghost?: { from: number; to: number; label: string } | null;
	/** Keeps each label inside the chart (ClampedMarkRow.tsx); without it, labels place as the shared marks do. */
	placement?: 'clamped';
}
