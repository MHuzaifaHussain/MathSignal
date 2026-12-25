// What a setup family asks the scatter plane to draw, and the plane's pure geometry. The plane reads its view, numbers,
// axis names and handles from the Scene and knows no family. Colors are roles; the plane and the key map them to tokens.
// Design and reasoning: decision 0032.

export type MarkColor = 'ink' | 'muted' | 'miss' | 'ochre';
export type LineStyle = 'solid' | 'dashed' | 'dotted';
export type DotShape = 'dot';
export type PlanePoint = readonly [number, number];

export interface Range {
	readonly min: number;
	readonly max: number;
}

/** The part of the data plane on show: x across, y up. */
export interface PlaneRanges {
	readonly x: Range;
	readonly y: Range;
}

/** A number on an axis; a minor one is left out where the plane is narrow. */
export interface Tick {
	readonly value: number;
	readonly minor: boolean;
}

export interface Dot {
	readonly at: PlanePoint;
	readonly shape: DotShape;
	readonly color: MarkColor;
}

/** A line across the whole view. */
export interface PlaneLine {
	readonly slope: number;
	readonly intercept: number;
	readonly style: LineStyle;
	readonly color: MarkColor;
}

/** One miss, from a dot to a line. Always drawn dotted. */
export interface PlaneSegment {
	readonly from: PlanePoint;
	readonly to: PlanePoint;
	readonly color: MarkColor;
}

export interface Handle {
	readonly id: string;
	readonly at: PlanePoint;
	readonly color: MarkColor;
}

/** The mark drawn beside a name in the key. */
export type KeySample =
	| { readonly kind: 'dot'; readonly shape: DotShape; readonly color: MarkColor }
	| { readonly kind: 'line'; readonly style: LineStyle; readonly color: MarkColor; readonly handle: boolean }
	| { readonly kind: 'segment'; readonly color: MarkColor };

export interface KeyEntry {
	readonly sample: KeySample;
	readonly name: string;
}

export interface Scene {
	readonly view: PlaneRanges;
	readonly ticks: { readonly x: readonly Tick[]; readonly y: readonly Tick[] };
	readonly gridStep: { readonly x: number; readonly y: number };
	readonly axisNames: { readonly x: string; readonly y: string };
	readonly dots: readonly Dot[];
	/** In paint order: a later line covers an earlier one. */
	readonly lines: readonly PlaneLine[];
	readonly segments: readonly PlaneSegment[];
	readonly handles: readonly Handle[];
	readonly key: readonly KeyEntry[];
}

/** What a family's board hands the plane. The plane knows no family: the board says where a handle may go. */
export interface ScatterPlaneProps {
	readonly scene: Scene;
	/** The side of the square plane, in px. */
	readonly size: number;
	/** Where the handle `id` ends up when it is dragged to `point`. */
	readonly constrain: (id: string, point: PlanePoint) => PlanePoint;
	/** The handle `id` was moved to `point`, already constrained. */
	readonly onMove: (id: string, point: PlanePoint) => void;
}

/**
 * What the plane paints, from back to front. Handles come last, so where the reader's line lies under another line, its
 * two handles still show where it is.
 */
export const PLANE_LAYERS = ['segments', 'lines', 'dots', 'handles'] as const satisfies readonly (keyof Scene)[];

const inRange = (value: number, { min, max }: Range): boolean => value >= min && value <= max;

export const clampToRange = (value: number, { min, max }: Range): number => Math.min(max, Math.max(min, value));

export const withinView = ([x, y]: PlanePoint, view: PlaneRanges): boolean => inRange(x, view.x) && inRange(y, view.y);

/** How far along its axis a value sits, in percent from the low end: the place of its HTML number beside the plane. */
export function tickPercent(value: number, range: Range): number {
	if (!(range.max > range.min)) throw new Error(`scene.tickPercent: ${range.min} to ${range.max} is not a range`);
	if (!inRange(value, range)) throw new Error(`scene.tickPercent: ${value} is outside ${range.min} to ${range.max}`);
	return ((value - range.min) / (range.max - range.min)) * 100;
}

/** The miss from a dot straight to a line's height there, cut at the edge when the line has left the view. */
export function clippedSegment(dot: PlanePoint, lineHeight: number, view: PlaneRanges, color: MarkColor): PlaneSegment {
	if (!withinView(dot, view)) throw new Error(`scene.clippedSegment: the dot (${dot[0]}, ${dot[1]}) is outside the view`);
	return { from: dot, to: [dot[0], clampToRange(lineHeight, view.y)], color };
}
