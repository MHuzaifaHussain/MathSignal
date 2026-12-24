// FunctionCurve's exact geometry: rulers (secants), how far a ruler's slope misses the tangent's, lines through a
// corner, and which drawn points leave the view. Fractions throughout; floats appear only where Mafs draws.
// Pure, so scripts/check-boards.mjs checks it. Design and reasoning: decision 0020.
import { absoluteFraction, addFractions, compareFractions, divideFractions, formatFraction, fraction, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import { decimalText, groupThousands } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { evaluate, isFloatCurve, slopeAt, type CurveFunction, type ExactFunction } from './functions.ts';
import { exactNumber, floatNumber, type BoardNumber } from './numbers.ts';

/**
 * Every number the board prints is written in full. The longest decimals on the week-2 grids have 9 places
 * ((1.501)³ = 3.381754501, and the S-curve's rise −0.006754501); decimalText throws on anything that needs more or
 * never terminates, so a value that can't be printed exactly fails loudly instead of being rounded.
 */
export const CURVE_DECIMAL_PLACES = 9;

export const numberText = (value: Fraction): string => decimalText(value, CURVE_DECIMAL_PLACES);

/** A number as shown and as spoken: "−0.75" and "minus 0.75". */
export function spokenNumber(value: Fraction): SpokenLine {
	const visible = numberText(value);
	return { visible, spoken: visible.replace('−', 'minus ') };
}

export interface CurvePoint {
	x: Fraction;
	y: Fraction;
}

export interface Ruler {
	start: CurvePoint;
	end: CurvePoint;
	rise: Fraction;
	run: Fraction;
	slope: Fraction;
}

/** The error both ruler functions throw for h = 0: a ruler of length 0 has no slope. */
const zeroRunError = (f: CurveFunction, a: Fraction) => new Error(`model.ruler: h = 0 on ${f.id} at ${f.variable} = ${formatFraction(a)} has no slope`);

/** The ruler from (a, f(a)) to (a + h, f(a + h)): rise over run. A ruler of length 0 has no slope, so h = 0 throws. */
export function ruler(f: ExactFunction, a: Fraction, h: Fraction): Ruler {
	if (h.numerator === 0) throw zeroRunError(f, a);
	const start = { x: a, y: evaluate(f, a) };
	const endX = addFractions(a, h);
	const end = { x: endX, y: evaluate(f, endX) };
	const rise = subtractFractions(end.y, start.y);
	return { start, end, rise, run: h, slope: divideFractions(rise, h) };
}

export type Miss = { kind: 'above' | 'below'; size: Fraction } | { kind: 'matches' };

/** How the ruler's slope compares with the tangent's at a, or null at a corner, where there is no tangent. */
export function miss(f: ExactFunction, a: Fraction, h: Fraction): Miss | null {
	const tangent = slopeAt(f, a);
	if (tangent.kind === 'corner') return null;
	return gapMiss(subtractFractions(ruler(f, a, h).slope, tangent.value));
}

/** An exact gap between a ruler's slope and the tangent's as a Miss: it matches at 0, else lies above or below by its size. */
function gapMiss(gap: Fraction): Miss {
	const order = compareFractions(gap, fraction(0, 1));
	if (order === 0) return { kind: 'matches' };
	return { kind: order > 0 ? 'above' : 'below', size: absoluteFraction(gap) };
}

// Rulers on any curve (R6): the curve* functions sit beside the frozen, exact-only ruler and miss, take exact or float
// curves, and return BoardNumbers. A number is exact when every input is (spec rule 8): an exact curve, or a float
// curve's declared exactValue or exactSlope; otherwise it is a float computed from the unrounded values.

/** True when the curve has a value at x: every exact curve everywhere, a float curve above its domain's edge. */
export function inDomain(f: CurveFunction, x: Fraction): boolean {
	if (!isFloatCurve(f) || f.domain === null) return true;
	return toNumber(x) > f.domain.above;
}

const outsideDomain = (caller: string, f: CurveFunction, x: Fraction) => new Error(`model.${caller}: ${f.id} has no value at ${f.variable} = ${formatFraction(x)}`);

/** f(x) as a BoardNumber: exact on an exact curve or at a float curve's declared exact point, else a float. */
export function curveValue(f: CurveFunction, x: Fraction): BoardNumber {
	if (!inDomain(f, x)) throw outsideDomain('curveValue', f, x);
	if (!isFloatCurve(f)) return exactNumber(evaluate(f, x));
	const exact = f.exactValue(x);
	return exact === null ? floatNumber(f.value(toNumber(x))) : exactNumber(exact);
}

export type BoardSlope = { kind: 'value'; value: BoardNumber } | { kind: 'corner'; left: Fraction; right: Fraction };

/** The tangent's slope at x: a corner on an exact curve where two pieces meet at an angle, else a BoardNumber. */
export function curveSlope(f: CurveFunction, x: Fraction): BoardSlope {
	if (!inDomain(f, x)) throw outsideDomain('curveSlope', f, x);
	if (!isFloatCurve(f)) {
		const slope = slopeAt(f, x);
		return slope.kind === 'corner' ? slope : { kind: 'value', value: exactNumber(slope.value) };
	}
	const exact = f.exactSlope(x);
	return { kind: 'value', value: exact === null ? floatNumber(f.slope(toNumber(x))) : exactNumber(exact) };
}

export interface BoardRuler {
	start: { x: Fraction; y: BoardNumber };
	end: { x: Fraction; y: BoardNumber };
	rise: BoardNumber;
	run: Fraction;
	slope: BoardNumber;
}

/** A BoardNumber's value as a float, unrounded: an exact one through toNumber, so the plane draws the same Fraction. */
export const asFloat = (n: BoardNumber): number => (n.kind === 'exact' ? toNumber(n.value) : n.value);

/**
 * The ruler from (a, f(a)) to (a + h, f(a + h)) on any curve. On an exact curve it is the frozen ruler's Fractions; on
 * a float curve the rise and slope are exact when both ends are, else floats from the unrounded end values.
 */
export function curveRuler(f: CurveFunction, a: Fraction, h: Fraction): BoardRuler {
	if (h.numerator === 0) throw zeroRunError(f, a);
	if (!isFloatCurve(f)) {
		const exact = ruler(f, a, h);
		return {
			start: { x: exact.start.x, y: exactNumber(exact.start.y) },
			end: { x: exact.end.x, y: exactNumber(exact.end.y) },
			rise: exactNumber(exact.rise),
			run: h,
			slope: exactNumber(exact.slope),
		};
	}
	const endX = addFractions(a, h);
	for (const x of [a, endX]) if (!inDomain(f, x)) throw outsideDomain('ruler', f, x);
	const start = { x: a, y: curveValue(f, a) };
	const end = { x: endX, y: curveValue(f, endX) };
	if (start.y.kind === 'exact' && end.y.kind === 'exact') {
		const rise = subtractFractions(end.y.value, start.y.value);
		return { start, end, rise: exactNumber(rise), run: h, slope: exactNumber(divideFractions(rise, h)) };
	}
	const rise = asFloat(end.y) - asFloat(start.y);
	return { start, end, rise: floatNumber(rise), run: h, slope: floatNumber(rise / toNumber(h)) };
}

export type BoardMiss = { kind: 'above' | 'below'; size: BoardNumber } | { kind: 'matches' };

/** An exact Miss as a BoardMiss: its size becomes an exact BoardNumber. */
const boardMissOf = (exact: Miss): BoardMiss => (exact.kind === 'matches' ? exact : { kind: exact.kind, size: exactNumber(exact.size) });

/** How the ruler's slope compares with the tangent's at a on any curve, or null at a corner, where there is no tangent. */
export function curveMiss(f: CurveFunction, a: Fraction, h: Fraction): BoardMiss | null {
	if (!isFloatCurve(f)) {
		const exact = miss(f, a, h);
		return exact === null ? null : boardMissOf(exact);
	}
	const tangent = curveSlope(f, a);
	if (tangent.kind === 'corner') return null;
	const slope = curveRuler(f, a, h).slope;
	if (slope.kind === 'exact' && tangent.value.kind === 'exact') return boardMissOf(gapMiss(subtractFractions(slope.value, tangent.value.value)));
	return floatMiss(asFloat(slope), asFloat(tangent.value));
}

/**
 * How a ruler's slope compares with the tangent's when either is a float: matches only when the two are equal, else
 * above or below by the float gap. Exported so the logit family's sigmoid ruler compares the same way (decision 0034).
 */
export function floatMiss(rulerSlope: number, tangentSlope: number): BoardMiss {
	const gap = rulerSlope - tangentSlope;
	if (gap === 0) return { kind: 'matches' };
	return { kind: gap > 0 ? 'above' : 'below', size: floatNumber(Math.abs(gap)) };
}

export type CornerLine = 'under' | 'above-right' | 'above-left';

/**
 * Where the line s·x through (0, 0) sits against a two-piece curve with its corner at (0, 0) and straight pieces. It
 * stays on or below the curve everywhere exactly when the left slope ≤ s ≤ the right slope; a steeper line rises above
 * the curve to the right of 0, a shallower one to the left.
 */
export function cornerLine(f: ExactFunction, s: Fraction): CornerLine {
	const origin = fraction(0, 1);
	const corner = slopeAt(f, origin);
	const straight = f.pieces.length === 2 && f.pieces.every((piece) => piece.coefficients.length <= 2);
	if (corner.kind !== 'corner' || !straight || compareFractions(evaluate(f, origin), origin) !== 0) {
		throw new Error(`model.cornerLine: ${f.id} is not two straight pieces meeting at a corner at (0, 0)`);
	}
	if (compareFractions(s, corner.right) > 0) return 'above-right';
	if (compareFractions(s, corner.left) < 0) return 'above-left';
	return 'under';
}

export interface View {
	x: readonly [Fraction, Fraction];
	y: readonly [Fraction, Fraction];
}

/**
 * True when a drawn point lies strictly outside the view. A point exactly on the edge counts as on the board: the
 * plane has no padding, so its dot is half drawn there, and its label is placed inward.
 */
export function offBoard(view: View, point: CurvePoint): boolean {
	const outside = (value: Fraction, [low, high]: readonly [Fraction, Fraction]) => compareFractions(value, low) < 0 || compareFractions(value, high) > 0;
	return outside(point.x, view.x) || outside(point.y, view.y);
}

/** True when the point (x, y) lies strictly outside the view (offBoard); a float y is compared as a float. */
export function pointOffView(view: View, x: Fraction, y: BoardNumber): boolean {
	if (y.kind === 'exact') return offBoard(view, { x, y: y.value });
	const [left, right] = view.x;
	const [low, high] = view.y;
	return compareFractions(x, left) < 0 || compareFractions(x, right) > 0 || y.value < toNumber(low) || y.value > toNumber(high);
}

export const viewNumbers = (view: View) => ({
	x: [toNumber(view.x[0]), toNumber(view.x[1])] as const,
	y: [toNumber(view.y[0]), toNumber(view.y[1])] as const,
});

/** Which side of its anchor a label sits on: 'e' to the right, 'n' above, 'se' below and to the right, and so on. */
export type Attach = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface FittedLabel {
	at: readonly [number, number];
	attach: Attach;
	/** Where Mafs' Text draws the text with attachDistance 0: the text anchor and baseline that `attach` gives. */
	textAt: readonly [number, number];
}

/** Label font size in pixels on the plane and the strip. */
export const LABEL_SIZE = 15;
/** The gap, in pixels, between a label's box and its anchor, on the attach side. */
export const LABEL_DISTANCE = 6;
/**
 * Advance widths of a 15px label's characters in pixels, in Atkinson Hyperlegible Next as measured in Chromium on
 * 2026-11-26 (getComputedTextLength); a character not listed counts as LABEL_WIDEST_CHARACTER. Every label is
 * measured with LABEL_WIDTH_SAFETY on top, so a fallback font that runs a little wider still fits.
 */
const LABEL_CHARACTER_WIDTHS: Readonly<Record<string, number>> = {
	...Object.fromEntries(Array.from('0123456789', (digit) => [digit, 9.5])),
	'(': 4.5, ')': 4.5, '.': 3.2, ',': 3.2, '−': 9.1, ' ': 4.3,
	a: 7.9, c: 7.2, e: 8.1, g: 8.4, i: 3.8, l: 3.9, n: 8.3, o: 8.3, p: 8.5, r: 5.4, s: 7.1, t: 4.9, u: 8.1, w: 10.6, y: 7.1,
};
const LABEL_WIDEST_CHARACTER = 12.7;
const LABEL_WIDTH_SAFETY = 1.08;

/** A label's width in pixels at LABEL_SIZE. */
export const labelWidth = (text: string): number =>
	Array.from(text).reduce((sum, character) => sum + (LABEL_CHARACTER_WIDTHS[character] ?? LABEL_WIDEST_CHARACTER), 0) * LABEL_WIDTH_SAFETY;
/**
 * Where a 15px label's ink sits around the y it is drawn at, in pixels up from that y, for each dominant baseline
 * Mafs' Text uses ('n' draws on the baseline, 's' hangs, 'e' and 'w' are centered), with Mafs' 3px text halo (1.5px
 * each side) included. Measured in Chromium on 2026-11-26 (canvas measureText, Atkinson Hyperlegible Next): on the
 * baseline the ink runs 3 below to 11 above, hanging 15 below to 1 below, centered 6.9 below to 7.1 above.
 */
const TEXT_EXTENT = { baseline: [-4.5, 12.5], hanging: [-16.5, 0.5], middle: [-8.5, 8.5] } as const;
/** Room kept between a label's box (halo included) and the plane's edge, in pixels. */
export const LABEL_EDGE_MARGIN = 4;

/**
 * An axis number with a real minus sign, on the plane and the strip; from 1,000 on its whole part is grouped ("1,000",
 * "1,200.5"), as every board number is. Week-2 views number nothing that large, so their text is unchanged.
 */
export function axisNumber(value: number): string {
	const sign = value < 0 ? '−' : '';
	const magnitude = Math.abs(value);
	if (magnitude < 1000) return `${sign}${magnitude}`;
	const [whole, decimals] = String(magnitude).split('.');
	if (!/^\d+$/.test(whole)) throw new Error(`model.axisNumber: ${value} has no plain decimal form`);
	return `${sign}${groupThousands(Number(whole))}${decimals === undefined ? '' : `.${decimals}`}`;
}

/** A label's box in grid units. */
export interface LabelBox {
	left: number;
	right: number;
	bottom: number;
	top: number;
}

/** Grid units per pixel across and up. */
export interface Scale {
	x: number;
	y: number;
}

/** Grid units per pixel across and up, on a plane `width` by `height` pixels showing these ranges. */
export function scaleOf(x: readonly [number, number], y: readonly [number, number], width: number, height: number): Scale {
	if (!(width > 0) || !(height > 0)) throw new Error(`FunctionCurve: the plane must be wider than 0px to place labels, got ${width} by ${height}`);
	return { x: (x[1] - x[0]) / width, y: (y[1] - y[0]) / height };
}

/** Grid units per pixel on a square plane `planeSize` pixels wide. */
export function planeScale(view: View, planeSize: number): Scale {
	const { x, y } = viewNumbers(view);
	return scaleOf(x, y, planeSize, planeSize);
}

const sides = (attach: Attach) => ({
	horizontal: attach.includes('e') ? 1 : attach.includes('w') ? -1 : 0,
	vertical: attach.includes('n') ? 1 : attach.includes('s') ? -1 : 0,
});

/**
 * Where to draw a label so its box sits `distance` pixels from the anchor on the attach side (a diagonal's share each
 * way on 'ne', 'se' and the like): the point given to Mafs' Text with attachDistance 0, which takes its text anchor
 * from 'e' or 'w' and its baseline from 'n' or 's'. Mafs' own attachDistance moves 'n' text down and 's' text up, onto
 * the anchor, so it isn't used.
 */
export function labelTextPoint(scale: Scale, at: readonly [number, number], attach: Attach, distance = LABEL_DISTANCE): readonly [number, number] {
	const { horizontal, vertical } = sides(attach);
	const share = horizontal !== 0 && vertical !== 0 ? Math.SQRT1_2 : 1;
	const x = at[0] + horizontal * distance * share * scale.x;
	if (vertical === 0) return [x, at[1]];
	const gap = distance * share * scale.y;
	// 'n': the box's bottom sits `gap` above the anchor; 's': its top sits `gap` below it.
	if (vertical === 1) return [x, at[1] + gap - TEXT_EXTENT.baseline[0] * scale.y];
	return [x, at[1] - gap - TEXT_EXTENT.hanging[1] * scale.y];
}

/** The box a label drawn at `textAt` covers, in grid units, from its text anchor and baseline. */
export function textBox(scale: Scale, textAt: readonly [number, number], attach: Attach, text: string): LabelBox {
	const { horizontal, vertical } = sides(attach);
	const width = labelWidth(text) * scale.x;
	const left = textAt[0] + (horizontal === 1 ? 0 : horizontal === -1 ? -width : -width / 2);
	const [below, above] = vertical === 1 ? TEXT_EXTENT.baseline : vertical === -1 ? TEXT_EXTENT.hanging : TEXT_EXTENT.middle;
	return { left, right: left + width, bottom: textAt[1] + below * scale.y, top: textAt[1] + above * scale.y };
}

/** The box a label covers, in grid units, on a square plane `planeSize` pixels wide (labelTextPoint, then textBox). */
export function labelBox(view: View, at: readonly [number, number], attach: Attach, text: string, planeSize: number, distance = LABEL_DISTANCE): LabelBox {
	const scale = planeScale(view, planeSize);
	return textBox(scale, labelTextPoint(scale, at, attach, distance), attach, text);
}

/** Whether a label is narrow enough for a plane `planeSize` pixels wide, wherever it sits; fitLabel throws on one that isn't. */
export const labelFitsAcross = (text: string, planeSize: number): boolean => labelWidth(text) <= planeSize - 2 * LABEL_EDGE_MARGIN;

/**
 * Keeps a label inside the plane at this size: its anchor is moved inward until its box (labelBox) clears every edge
 * by LABEL_EDGE_MARGIN pixels, whichever side it hangs from. Throws when the label can't fit at all. Pure, so
 * scripts/check-boards.mjs checks every reachable label without a browser.
 */
export function fitLabel(view: View, at: readonly [number, number], attach: Attach, text: string, planeSize: number, distance = LABEL_DISTANCE): FittedLabel {
	const { x, y } = viewNumbers(view);
	const box = labelBox(view, at, attach, text, planeSize, distance);
	const scale = planeScale(view, planeSize);
	const marginX = LABEL_EDGE_MARGIN * scale.x;
	const marginY = LABEL_EDGE_MARGIN * scale.y;
	if (box.right - box.left > x[1] - x[0] - 2 * marginX || box.top - box.bottom > y[1] - y[0] - 2 * marginY) {
		throw new Error(`FunctionCurve: the label "${text}" doesn't fit a ${planeSize}px plane`);
	}
	// How far the box must move to clear the low edge, else the high edge; 0 when it already fits.
	const nudge = (low: number, high: number, edgeLow: number, edgeHigh: number) => Math.max(edgeLow - low, 0) + Math.min(edgeHigh - high, 0);
	const moveX = nudge(box.left, box.right, x[0] + marginX, x[1] - marginX);
	const moveY = nudge(box.bottom, box.top, y[0] + marginY, y[1] - marginY);
	const fitted = [at[0] + moveX, at[1] + moveY] as const;
	return { at: fitted, attach, textAt: labelTextPoint(scale, fitted, attach, distance) };
}
