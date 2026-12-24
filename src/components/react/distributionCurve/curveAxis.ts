// The axis of stops a DistributionCurve setup reads, shades and draws on (decision 0035): whole values with 0027's
// support axis, or a continuous stretch cut into at most 17 stops with an optional "more than" slot after its end. Every
// x on the chart goes through xPercent, so the curve, the shaded stretch, the lump and the marks agree. Pure, so
// scripts/check-boards.mjs checks it.
import { addFractions, compareFractions, divideFractions, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { positionLine, positionText, ratioLine } from '../distributionBoard/chanceNumbers.ts';
import { across } from '../distributionBoard/columnAxis.ts';
import { AREAS, labelWidthPx, MIN_LABEL_GAP_PX, SCALED_CHROME_AREAS, validateAxis, type Lump, type SupportAxis } from '../distributionBoard/supportAxis.ts';

/** Whole values, drawn as 0027's columns: the bars, ticks, lump and thinning are the count mode's. */
export interface DiscreteAxis {
	kind: 'discrete';
	support: SupportAxis;
}

export interface ContinuousAxis {
	kind: 'continuous';
	from: Fraction;
	to: Fraction;
	step: Fraction;
	/** The slot right after `to`, one step wide, holding every value past it ("more than 40 minutes"). */
	lump: Lump | null;
	/** "T", "X". */
	variable: SpokenLine;
	unit: { one: string; many: string };
	/** "per minute", "per cm", or empty where heights are bare numbers. */
	per: SpokenLine;
	/** "of the waits", "of the sand", "of the belief". */
	noun: string;
	/** The labeled ticks, each on a stop and labeled with its own value. */
	ticks: readonly { at: Fraction; label: string }[];
}

export type CurveAxis = DiscreteAxis | ContinuousAxis;

/** A value as its bare reduced fraction: "5/16" / "5 over 16", and a whole one as "1". */
export const bareFraction = (value: Fraction): SpokenLine => (value.denominator === 1 ? positionLine(value) : ratioLine(value.numerator, value.denominator));

/** Whether a tick's or gridline's label writes its own value, as a decimal or as a bare fraction. */
export const labelsValue = (label: string, value: Fraction): boolean => label === positionText(value) || label === bareFraction(value).visible;

/** The most stops a continuous axis has: the slider grid every curve page shares (quarters of 4 cm, 2.5 minutes of 40, sixteenths of 1). */
export const MAX_STOPS = 17;

/** How many steps fit from `from` to `to`; not whole when the step doesn't divide the axis. */
const stepsAcross = (axis: ContinuousAxis): Fraction => divideFractions(subtractFractions(axis.to, axis.from), axis.step);

/** The stop `index` steps after the start of a continuous axis. */
export const stopAt = (axis: ContinuousAxis, index: number): Fraction => addFractions(axis.from, multiplyFractions(axis.step, fraction(index, 1)));

/** Every half step from half a value before `first` to half a value past `last`. */
export const halfSteps = (first: number, last: number): Fraction[] => Array.from({ length: 2 * (last - first + 1) + 1 }, (_, index) => fraction(2 * first - 1 + index, 2));

/**
 * Every stop: on a continuous axis from `from` to `to` in steps of `step`; on a discrete axis every half step from half
 * a value before the first to half a value past the last, the positions a reading can stand on.
 */
export function stopsOf(axis: CurveAxis): Fraction[] {
	if (axis.kind === 'discrete') return halfSteps(axis.support.first, axis.support.last);
	const steps = toNumber(stepsAcross(axis));
	return Array.from({ length: steps + 1 }, (_, index) => stopAt(axis, index));
}

/**
 * Where x sits across the column area, in percent. A continuous axis maps [from, to], plus one step for its lump slot;
 * a discrete axis maps as its columns do (supportAxis.columnCenter at a whole value). Never clamped: a ghost σ span may
 * start left of the axis, as on the count boards.
 */
export function xPercent(axis: CurveAxis, x: Fraction | number): number {
	const at = typeof x === 'number' ? x : toNumber(x);
	if (axis.kind === 'discrete') {
		const { first, last, lump } = axis.support;
		return across(at, first, last + (lump ? 1 : 0));
	}
	const from = toNumber(axis.from);
	const span = toNumber(axis.to) - from + (axis.lump ? toNumber(axis.step) : 0);
	return ((at - from) / span) * 100;
}

/**
 * Drawn heights keep 10 decimals of a percent. Math.exp may differ in its last digit between Node and the reader's
 * browser, and an unrounded height would then not match the server's markup at hydration.
 */
const PERCENT_PRECISION = 1e10;
export const drawnPercent = (percent: number): number => Math.round(percent * PERCENT_PRECISION) / PERCENT_PRECISION;

/** Every column area a reader can reach, as its width at scale 1: the three viewports at each text size, and 320 px with the chrome scaled. */
const READER_AREAS = [...AREAS.flatMap((area) => [1, 1.25, 1.5].map((scale) => area / scale)), ...SCALED_CHROME_AREAS];

/** The labeled ticks' boxes at one area, left to right; the lump's short label ends at the area's right edge. */
function labelBoxes(axis: ContinuousAxis, areaPx: number): { label: string; left: number; right: number }[] {
	const centered = axis.ticks.map(({ at, label }) => {
		const width = labelWidthPx(label, 'tick');
		const left = (xPercent(axis, at) / 100) * areaPx - width / 2;
		return { label, left, right: left + width };
	});
	const end = axis.lump ? [{ label: axis.lump.short, left: areaPx - labelWidthPx(axis.lump.short, 'tick'), right: areaPx }] : [];
	return [...centered, ...end].sort((a, b) => a.left - b.left);
}

/** Throws, naming the setup and the first problem: stops whole and at most 17, the lump right after the end, ticks on stops and apart. */
export function validateCurveAxis(axis: CurveAxis, setupId: string): void {
	if (axis.kind === 'discrete') {
		validateAxis(axis.support, setupId);
		return;
	}
	const fail = (problem: string) => {
		throw new Error(`DistributionCurve: setup "${setupId}" ${problem}.`);
	};
	if (axis.step.numerator <= 0 || compareFractions(axis.from, axis.to) >= 0) fail('needs an axis that runs forward in positive steps');
	const steps = stepsAcross(axis);
	if (steps.denominator !== 1) fail(`has a step of ${positionText(axis.step)}, which doesn't divide its axis`);
	const stops = stopsOf(axis);
	if (stops.length > MAX_STOPS) fail(`has ${stops.length} stops, more than ${MAX_STOPS}`);
	if (axis.lump && axis.lump.from !== toNumber(axis.to)) fail(`has its lump at ${axis.lump.from}; it must start right after the axis end, ${positionText(axis.to)}`);
	for (const { at, label } of axis.ticks) {
		if (!stops.some((stop) => compareFractions(stop, at) === 0)) fail(`has a tick at ${positionText(at)}, which is not a stop`);
		if (!labelsValue(label, at)) fail(`has the tick at ${positionText(at)} labeled "${label}"`);
	}
	for (const area of READER_AREAS) {
		const boxes = labelBoxes(axis, area);
		boxes.slice(1).forEach((box, index) => {
			if (box.left - boxes[index].right < MIN_LABEL_GAP_PX) fail(`has the axis labels "${boxes[index].label}" and "${box.label}" closer than ${MIN_LABEL_GAP_PX} px at ${Math.round(area * 10) / 10} px`);
		});
	}
}
