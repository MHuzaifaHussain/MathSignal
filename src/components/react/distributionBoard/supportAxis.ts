// The support a count or sums chart draws (decision 0027, spec "Supports, scales and the 'K or more' column"): a
// first and a last value, an optional "K or more" lump, and the label width model that decides which tick labels a
// narrow chart keeps. Mode-neutral, so 0028's density lump can reuse it. Pure, so scripts/check-boards.mjs checks
// every threshold against the CSS container queries that apply it.
import type { SpokenLine } from '../guided/spokenLine.ts';
import type { ChartTick } from './chartTypes.ts';
import { across, fitsAt320, MIN_LABELED_COLUMN_PX, tickEvery } from './columnAxis.ts';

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

export type LabelKind = 'tick' | 'mark' | 'pair';
export type NearLumpRank = 1 | 2;

/** Pixels per rem at the default text size; a text scale multiplies every rem size. */
export const REM_PX = 16;
/** `.ms-cols-tick`: 0.8125rem in the tabular mono font, whose digits advance 0.632em. */
export const TICK_FONT_REM = 0.8125;
export const TICK_GLYPH_EM = 0.64;
/** `.ms-mark-label` and `.ms-span-label`: 0.8125rem, 600 weight, the UI font. */
export const MARK_FONT_REM = 0.8125;
/**
 * Upper bounds per glyph class, in em, over the advances measured in the browser: 0.656 for the widest digit, 0.303 for
 * a space, 0.695 for "≈", 0.324 for a parenthesis.
 */
export const MARK_EM = { digit: 0.66, letter: 0.68, space: 0.31, symbol: 0.7, punctuation: 0.33 } as const;
/** The pair grid's cells, "2,5": tabular digits advance 0.632em and the comma 0.252em. */
export const PAIR_FONT_REM = 0.75;
export const PAIR_EM = { digit: 0.64, comma: 0.26 } as const;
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

const MARK_SYMBOLS = new Set(['≈', '=', '+', 'μ', 'σ']);
const MARK_PUNCTUATION = new Set(['.', ',', ':', '(', ')']);
/** The ordinary space, and the no-break space chanceNumbers.ts holds "≈" to its number with. */
const MARK_SPACES = new Set([' ', ' ']);

function markGlyphEm(glyph: string, text: string): number {
	if (/^\d$/u.test(glyph)) return MARK_EM.digit;
	if (MARK_SYMBOLS.has(glyph)) return MARK_EM.symbol;
	if (MARK_PUNCTUATION.has(glyph)) return MARK_EM.punctuation;
	if (MARK_SPACES.has(glyph)) return MARK_EM.space;
	if (/^\p{L}$/u.test(glyph)) return MARK_EM.letter;
	throw new Error(`supportAxis.labelWidthPx: no width class for "${glyph}" in "${text}"`);
}

function pairGlyphEm(glyph: string, text: string): number {
	if (/^\d$/u.test(glyph)) return PAIR_EM.digit;
	if (glyph === ',') return PAIR_EM.comma;
	throw new Error(`supportAxis.labelWidthPx: no width class for "${glyph}" in the pair "${text}"`);
}

/** A label's width by the model: glyph ems × font rem × 16 × scale, an upper bound. */
export function labelWidthPx(text: string, kind: LabelKind, scale = 1): number {
	if (!(scale > 0)) throw new Error(`supportAxis.labelWidthPx: the scale must be positive, got ${scale}`);
	const glyphs = Array.from(text);
	if (kind === 'tick') return glyphs.length * TICK_GLYPH_EM * TICK_FONT_REM * REM_PX * scale;
	const glyphEm = kind === 'mark' ? markGlyphEm : pairGlyphEm;
	const em = glyphs.reduce((sum, glyph) => sum + glyphEm(glyph, text), 0);
	return em * (kind === 'mark' ? MARK_FONT_REM : PAIR_FONT_REM) * REM_PX * scale;
}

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
		if (rank === 3) throw new Error(`supportAxis: the axis ${axis.first}..${axis.last} needs a third near-lump query at ${threshold.toFixed(1)} px; only two exist.`);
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

/** Every value's tick, then the lump's: kept, end-aligned and labeled with its short form. */
export function tickPlan(axis: SupportAxis): ChartTick[] {
	const ranks = nearLumpRanks(axis);
	const ticks: ChartTick[] = thinnedValues(axis).map(({ value, thin }) => {
		const tick: ChartTick = { key: String(value), x: columnCenter(axis, value), label: String(value), thin };
		const rank = ranks.get(value);
		return rank ? { ...tick, nearLump: rank } : tick;
	});
	if (axis.lump) ticks.push({ key: 'lump', x: columnCenter(axis, 'lump'), label: axis.lump.short, thin: false, keep: true, end: true });
	return ticks;
}

/** Whether the CSS hides this tick's label at this column area (scale 1; a scale enters as area ÷ scale). */
function tickHidden(axis: SupportAxis, tick: ChartTick, areaPx: number): boolean {
	if (tick.keep) return false;
	if (tick.thin && areaPx <= queryAreaPx(thinningQueryRem(columnsOf(axis)))) return true;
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
			return { label: tick.label, left: center - width / 2, right: center + width / 2 };
		})
		.sort((a, b) => a.left - b.left);
}

/**
 * Where a μ, σ or ghost label sits on its row: centered on its mark, then clamped inside the row (ruling 9), so a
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
