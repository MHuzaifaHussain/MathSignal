// The support a count or sums chart draws (decision 0027 item 3): a
// first and a last value, an optional "K or more" lump, and which tick labels a narrow chart keeps, by the label width
// model in labelWidths.ts. Mode-neutral, so 0028's density lump can reuse it. Pure, so scripts/check-boards.mjs checks
// every threshold against the CSS container queries that apply it.
import { compareFractions, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import type { ChartColumn, ChartGridline, ChartTick } from './chartTypes.ts';
import { across, columnHeight, fitsAt320, MIN_LABELED_COLUMN_PX, tickEvery } from './columnAxis.ts';
import type { Gridline } from './familySetups.ts';
import { labelWidthPx, REM_PX } from './labelWidths.ts';

// The width model's names, for the checks that read the axis and its labels together.
export { labelWidthPx, MARK_EM, PAIR_EM, PAIR_FONT_REM, REM_PX, TICK_GLYPH_EM } from './labelWidths.ts';

/** The last column of an unbounded support: every value from `from` on, written with its own relation. */
export interface Lump {
	from: number;
	relation: '≥' | '>';
	/** The axis label, "16+". */
	short: string;
	/** The sentence form, "16 or more". */
	words: string;
}

export interface SupportAxis {
	first: number;
	last: number;
	lump: Lump | null;
	/** "X", "T" or "X + Y" / "X plus Y". */
	variable: SpokenLine;
	unit: { one: string; many: string };
}

export type NearLumpRank = 1 | 2;

/** The narrowest clear space between two labels on one row. */
export const MIN_LABEL_GAP_PX = 2;
/** The 1.75rem gridline gutter beside the column area, inside the `ms-cols` container. */
export const GUTTER_PX = 28;
/** Column areas at 320, 375 and about 450 px viewports at scale 1. */
export const AREAS = [242, 297, 372] as const;
/** The worst areas a reader can reach at a 320 px viewport, with the rem chrome scaled: (320 − 78s)/s at 1.25 and 1.5. */
export const SCALED_CHROME_AREAS = [178.0, 135.3] as const;
/** Below this no reachable chart goes, so a label that only collides below it needs no query. */
const SMALLEST_REACHABLE_AREA = Math.min(...SCALED_CHROME_AREAS);

/** Value columns, plus one for the lump. */
export function columnsOf(axis: SupportAxis): number {
	return axis.last - axis.first + 1 + (axis.lump ? 1 : 0);
}

/** The middle of a value's column, or the lump's, in percent of the column area. */
export function columnCenter(axis: SupportAxis, value: number | 'lump'): number {
	const lastColumn = axis.last + (axis.lump ? 1 : 0);
	if (value === 'lump') {
		if (!axis.lump) throw new Error('supportAxis.columnCenter: this axis has no lump');
		return across(axis.last + 1, axis.first, lastColumn);
	}
	if (!Number.isInteger(value) || value < axis.first || value > axis.last) {
		throw new Error(`supportAxis.columnCenter: ${value} is not a value from ${axis.first} to ${axis.last}`);
	}
	return across(value, axis.first, lastColumn);
}

/** The container width, in rem, below which every second value label hides: the gutter plus 24 px per column. */
export function thinningQueryRem(columns: number): number {
	return (GUTTER_PX + MIN_LABELED_COLUMN_PX * columns) / REM_PX;
}

/** The column area at which a `max-width` container query of this many rem starts to apply. */
function queryAreaPx(queryRem: number): number {
	return queryRem * REM_PX - GUTTER_PX;
}

/** True when μ ± σ stays over the value columns, [first − 1/2, last + 1/2], never a lump; compared exactly by σ². */
export function spreadFitsColumns(mean: Fraction, variance: Fraction, { first, last }: Pick<SupportAxis, 'first' | 'last'>): boolean {
	const room = [subtractFractions(mean, fraction(2 * first - 1, 2)), subtractFractions(fraction(2 * last + 1, 2), mean)];
	return room.every((distance) => distance.numerator >= 0 && compareFractions(variance, multiplyFractions(distance, distance)) <= 0);
}

/** Throws, naming the setup, when the axis is malformed or has more columns than fit at 320 px. */
export function validateAxis(axis: SupportAxis, setupId: string): void {
	if (!Number.isInteger(axis.first) || !Number.isInteger(axis.last) || axis.first > axis.last) {
		throw new Error(`DistributionBoard: setup "${setupId}" has an axis from ${axis.first} to ${axis.last}; it needs whole values, first up to last.`);
	}
	if (axis.lump && axis.lump.from !== axis.last + 1) {
		throw new Error(`DistributionBoard: setup "${setupId}" has its lump at ${axis.lump.from}; it must come right after the last value, ${axis.last}.`);
	}
	fitsAt320(columnsOf(axis), setupId);
	nearLumpRanks(axis);
}

const centerFraction = (axis: SupportAxis, value: number) => columnCenter(axis, value) / 100;
const tickWidth = (label: string) => labelWidthPx(label, 'tick');

/** Value labels as the thinning rule plans them: every second value from `first`, and the value next to the lump dropped. */
function thinnedValues(axis: SupportAxis): { value: number; thin: boolean }[] {
	const every = tickEvery(columnsOf(axis));
	const values = Array.from({ length: axis.last - axis.first + 1 }, (_, index) => axis.first + index);
	return values.map((value) => ({
		value,
		thin: (value - axis.first) % every !== 0 || (every === 2 && axis.lump !== null && value === axis.last),
	}));
}

/**
 * The narrowest area at which the `rank`-th last kept value label clears its neighbors by MIN_LABEL_GAP_PX, with the
 * ranks after it hidden: the end-aligned lump label on its right, the kept label before it on its left. Both gaps
 * grow with the area, so the larger of the two crossings is the threshold.
 */
function rankThresholdPx(axis: SupportAxis, rank: number): number | null {
	if (!axis.lump) return null;
	const kept = thinnedValues(axis).filter((tick) => !tick.thin).map((tick) => tick.value);
	const index = kept.length - rank;
	if (index < 0) return null;
	const value = kept[index];
	const halfWidth = tickWidth(String(value)) / 2;
	const fromLump = (tickWidth(axis.lump.short) + halfWidth + MIN_LABEL_GAP_PX) / (1 - centerFraction(axis, value));
	if (index === 0) return fromLump;
	const before = kept[index - 1];
	const fromBefore = (halfWidth + tickWidth(String(before)) / 2 + MIN_LABEL_GAP_PX) / (centerFraction(axis, value) - centerFraction(axis, before));
	return Math.max(fromLump, fromBefore);
}

/** The value labels that need a near-lump query, by rank; throws if a reachable area would need a third. */
function nearLumpRanks(axis: SupportAxis): Map<number, NearLumpRank> {
	const ranks = new Map<number, NearLumpRank>();
	const kept = thinnedValues(axis).filter((tick) => !tick.thin).map((tick) => tick.value);
	for (const rank of [1, 2, 3]) {
		const threshold = rankThresholdPx(axis, rank);
		if (threshold === null || threshold <= SMALLEST_REACHABLE_AREA) break;
		if (rank === 3) throw new Error(`supportAxis: the axis ${axis.first}..${axis.last} needs a third near-lump query at ${Math.round(threshold * 10) / 10} px; only two exist.`);
		ranks.set(kept[kept.length - rank], rank as NearLumpRank);
	}
	return ranks;
}

/** The column area below which the label of this rank collides, by the width model. */
export function nearLumpAreaPx(axis: SupportAxis, rank: NearLumpRank): number {
	if (![...nearLumpRanks(axis).values()].includes(rank)) {
		throw new Error(`supportAxis.nearLumpAreaPx: the axis ${axis.first}..${axis.last} has no near-lump rank ${rank}`);
	}
	return rankThresholdPx(axis, rank) as number;
}

/** The near-lump container query for this rank: that area plus the gutter, in rem, rounded up to a quarter rem. */
export function nearLumpQueryRem(axis: SupportAxis, rank: NearLumpRank): number {
	return Math.ceil(((nearLumpAreaPx(axis, rank) + GUTTER_PX) / REM_PX) * 4) / 4;
}

/**
 * On an axis with no lump, the narrowest area at which the kept label before the last clears the last one, which then
 * stops at the area's right edge (clamped) just as an end-aligned lump label does; null when the axis has a lump.
 */
function nearEdgeAreaPx(axis: SupportAxis): number | null {
	if (axis.lump) return null;
	const kept = thinnedValues(axis).filter((tick) => !tick.thin).map((tick) => tick.value);
	const [before, last] = kept.slice(-2);
	if (before === undefined || last !== axis.last) return null;
	return (tickWidth(String(last)) + tickWidth(String(before)) / 2 + MIN_LABEL_GAP_PX) / (1 - centerFraction(axis, before));
}

/** The near-edge container query of a lump-less axis: that area plus the gutter, in rem, rounded up to a quarter rem. */
export function nearEdgeQueryRem(axis: SupportAxis): number {
	const area = nearEdgeAreaPx(axis);
	if (area === null) throw new Error(`supportAxis.nearEdgeQueryRem: the axis ${axis.first}..${axis.last} has no near-edge label`);
	return Math.ceil(((area + GUTTER_PX) / REM_PX) * 4) / 4;
}

/** Every value's tick, then the lump's: kept, end-aligned and labeled with its short form. */
export function tickPlan(axis: SupportAxis): ChartTick[] {
	const ranks = nearLumpRanks(axis);
	const ticks: ChartTick[] = thinnedValues(axis).map(({ value, thin }) => {
		// With no end-aligned lump label at the right edge, value labels clamp inside the area: the sums "12" outgrows
		// its column at a large text size.
		const tick: ChartTick = { key: String(value), x: columnCenter(axis, value), label: String(value), thin, ...(axis.lump ? {} : { clamped: true as const }) };
		const rank = ranks.get(value);
		return rank ? { ...tick, nearLump: rank } : tick;
	});
	if (axis.lump) ticks.push({ key: 'lump', x: columnCenter(axis, 'lump'), label: axis.lump.short, thin: false, keep: true, end: true });
	// Beside the clamped last label, the kept label before it hides on the narrowest charts (200 % zoom on a phone).
	const nearEdge = nearEdgeAreaPx(axis) === null ? null : String(thinnedValues(axis).filter((tick) => !tick.thin).at(-2)?.value);
	return nearEdge === null ? ticks : ticks.map((tick) => (tick.label === nearEdge ? { ...tick, nearEdge: true as const } : tick));
}

/** Whether the CSS hides this tick's label at this column area (scale 1; a scale enters as area ÷ scale). */
function tickHidden(axis: SupportAxis, tick: ChartTick, areaPx: number): boolean {
	if (tick.keep) return false;
	if (tick.thin && areaPx <= queryAreaPx(thinningQueryRem(columnsOf(axis)))) return true;
	if (tick.nearEdge && areaPx <= queryAreaPx(nearEdgeQueryRem(axis))) return true;
	return tick.nearLump !== undefined && areaPx <= queryAreaPx(nearLumpQueryRem(axis, tick.nearLump));
}

/** The shown labels' boxes, left to right, as the CSS lays them out at this column area. */
export function tickBoxes(axis: SupportAxis, areaPx: number): { label: string; left: number; right: number }[] {
	if (!(areaPx > 0)) throw new Error(`supportAxis.tickBoxes: the area must be positive, got ${areaPx}`);
	return tickPlan(axis)
		.filter((tick) => tick.label !== '' && !tickHidden(axis, tick, areaPx))
		.map((tick) => {
			const width = tickWidth(tick.label);
			if (tick.end) return { label: tick.label, left: areaPx - width, right: areaPx };
			const center = (tick.x / 100) * areaPx;
			const left = tick.clamped ? Math.min(Math.max(0, center - width / 2), areaPx - width) : center - width / 2;
			return { label: tick.label, left, right: left + width };
		})
		.sort((a, b) => a.left - b.left);
}

/**
 * Where a μ, σ or ghost label sits on its row: centered on its mark, then clamped inside the row (decision 0027 item 12), so a
 * label beside its mark replaces one cut off at the chart's edge.
 */
export function markLabelBox(middlePercent: number, labelPx: number, rowPx: number): { leftPercent: number } {
	if (!(rowPx > 0)) throw new Error(`supportAxis.markLabelBox: the row must be wider than 0 px, got ${rowPx}`);
	if (!(middlePercent >= 0 && middlePercent <= 100)) throw new Error(`supportAxis.markLabelBox: the middle must be 0 to 100 %, got ${middlePercent}`);
	if (!(labelPx >= 0 && labelPx <= rowPx)) throw new Error(`supportAxis.markLabelBox: a ${labelPx} px label does not fit a ${rowPx} px row`);
	const centeredLeft = (middlePercent / 100) * rowPx - labelPx / 2;
	const left = Math.min(Math.max(centeredLeft, 0), rowPx - labelPx);
	return { leftPercent: (left / rowPx) * 100 };
}

// ---- Columns and gridlines, shared by the count and sums charts ----

/**
 * The column for one value (or the lump) at its chance, on a chart whose top is `yMax`. A column with no chance is
 * hidden, but the one being read keeps a dotted stub at the baseline (decision 0027 item 15): you are reading here, and
 * nothing is here.
 */
export function chanceColumn(axis: SupportAxis, value: number | 'lump', chance: number, look: boolean, yMax: number): ChartColumn {
	const width = 100 / columnsOf(axis);
	const column: ChartColumn = { key: String(value), left: columnCenter(axis, value) - width / 2, width, height: columnHeight(chance, yMax), nonzero: chance > 0, look };
	return look && chance === 0 ? { ...column, impossible: true, outlineHeight: 0 } : column;
}

/** A setup's gridlines at their heights on a chart whose top is `yMax`. */
export function gridlinesOf(gridlines: readonly Gridline[], yMax: number): ChartGridline[] {
	return gridlines.map(({ value, label, solid }) => ({ y: columnHeight(toNumber(value), yMax), label, solid }));
}
