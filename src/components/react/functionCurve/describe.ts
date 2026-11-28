// Every sentence FunctionCurve shows or speaks, as { visible, spoken } pairs: the screen writes "x = −0.5" and "y = x²",
// a screen reader hears "x equals minus 0.5" and "y equals x squared". Pure, so scripts/check-boards.mjs pins every
// string. Board strings are plain Unicode, never KaTeX (decision 0007). Design and reasoning: decision 0020.
import { absoluteFraction, addFractions, compareFractions, fraction, type Fraction } from '../boardMath.ts';
import { capitalize } from '../boardText.ts';
import { canShowAnswer } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { evaluate, isFloatCurve, type CurveFunction } from './functions.ts';
import * as floatCopy from './floatRulerCopy.ts';
import { asFloat, cornerLine, curveMiss, curveRuler, curveSlope, curveValue, numberText, ruler, spokenNumber, type BoardMiss, type BoardRuler } from './model.ts';
import { equalsLine, exactNumber, listLine, numberLine, positionLine, sizeLine, type BoardNumber } from './numbers.ts';
import { H_LADDER, PRE_CHECK_H_INDICES, SLIDE_X_INDICES, curveOf, guessValue, pointOffView, pointValue, rulerPresetOf, setupGuessValue, type Choice, type RulerPresetId, type Stage } from './setups.ts';
import {
	allowedHIndices,
	covered,
	curveFor,
	curveNameFor,
	curveViewFor,
	exactCurveFor,
	hasCornerLines,
	hOf,
	lineSlopeOf,
	lineSlopesOf,
	pointOf,
	setupOf,
	type Action,
	type CurveState,
} from './state.ts';

type Part = string | SpokenLine;

/** Joins plain text and spoken pairs into one pair. */
export function line(...parts: Part[]): SpokenLine {
	const visible = parts.map((part) => (typeof part === 'string' ? part : part.visible)).join('');
	const spoken = parts.map((part) => (typeof part === 'string' ? part : part.spoken)).join('');
	return { visible, spoken };
}

const EQUALS: SpokenLine = { visible: ' = ', spoken: ' equals ' };
const num = spokenNumber;
const isOne = (value: Fraction) => value.numerator === value.denominator;
const squares = (value: Fraction) => (isOne(value) ? 'square' : 'squares');
/** Rulers this long or longer print their rise even with a float end (spec rule 5): the pre-Check lengths. */
const RISE_SHOWN_FROM = fraction(1, 4);
/** True for a setup whose sentences live in floatRulerCopy.ts. */
const hasOwnCopy = (state: CurveState): boolean => setupOf(state).copy !== undefined;

export const STAGE_LABELS: Readonly<Record<Stage, string>> = { slide: 'Slide', ruler: 'Ruler', tangent: 'Tangent', 'slope-curve': 'Slope curve' };

export const CONTROL_LABELS = {
	h: 'Ruler length h',
	lineSlope: 'Line slope s',
	showAs: 'Show as',
	check: 'Check',
	showAnswer: 'Show the answer',
	lines: 'Lines under the corner',
	presets: 'Curve presets',
	presetsCaption: 'Curves',
} as const;

export const CHOICE_OPTIONS: readonly { value: Choice; label: string }[] = [
	{ value: 'one', label: 'One slope' },
	{ value: 'two', label: 'Two different slopes' },
];

const variableOf = (state: CurveState) => curveFor(state).variable;
/** A grid position: "x = 1", spoken "x equals 1". */
const at = (variable: string, value: Fraction): SpokenLine => line(variable, EQUALS, positionLine(value));
/** A value: "y = 1" or "y ≈ 1.6487", never "y = ≈ 1.6487". */
const valueAt = (variable: string, value: BoardNumber): SpokenLine => line(variable, ' ', equalsLine(value));
const pointAt = (state: CurveState) => at(variableOf(state), pointOf(state));
/** A slope on either side of a corner, always exact. */
const cornerSide = (value: Fraction): SpokenLine => numberLine(exactNumber(value));

/** The point the setup asks about: x = 1 on ruler-to-tangent, x = 0 on corner. */
function questionPoint(state: CurveState): { f: CurveFunction; a: Fraction; name: SpokenLine } {
	const preset = rulerPresetOf(setupOf(state).openingPreset);
	return { f: preset.curve, a: pointValue(preset.xIndex), name: preset.name };
}

/** The guess slider's label, "Your slope at x = 1". */
export function guessLabel(state: CurveState): string {
	if (hasOwnCopy(state)) return (floatCopy.guessLabel(state) as SpokenLine).visible;
	const { f, a } = questionPoint(state);
	return `Your slope at ${f.variable} = ${numberText(a)}`;
}

/** The choice's legend, "Slope at x = 0". */
export function choiceLegend(state: CurveState): string {
	const { f, a } = questionPoint(state);
	return `Slope at ${f.variable} = ${numberText(a)}`;
}

/** The guess slider's label in words, where the setup gives one; it replaces the slider's accessible name. */
export const guessSpokenLabel = (state: CurveState): string | undefined => setupOf(state).guessLabel?.spoken;

export function pointLabel(state: CurveState): string {
	return `Point ${variableOf(state)}`;
}

export function statusLine(state: CurveState): SpokenLine | null {
	if (hasOwnCopy(state)) return floatCopy.statusLine(state);
	if (!covered(state)) return null;
	const { f, a } = questionPoint(state);
	if (setupOf(state).guess) return line('Find the slope exactly at ', at(f.variable, a), ': try rulers on both sides, set your guess, then press Check.');
	return line('Try rulers on both sides of ', at(f.variable, a), ', then choose One slope or Two different slopes and press Check.');
}

export function boardLabel(state: CurveState): SpokenLine {
	if (hasOwnCopy(state)) return floatCopy.boardLabel(state) as SpokenLine;
	const name = curveNameFor(state);
	const from = line(' with a ruler from ', pointAt(state), '.');
	if (!covered(state)) {
		return line('The curve ', name, from, ` Move the point with the ${pointLabel(state)} slider and choose the ruler with Ruler length h.`);
	}
	if (setupOf(state).guess) {
		return line('The curve ', name, from, ' Choose the ruler with the Ruler length h slider, set Your slope at ', pointAt(state), ', then press Check.');
	}
	return line('The ', name, ' curve', from, ' Try ruler lengths on both sides with the Ruler length h slider, choose One slope or Two different slopes, then press Check.');
}

/** The note under the h slider. */
export function hNote(state: CurveState): SpokenLine {
	if (hasOwnCopy(state)) return floatCopy.ladderNote(state) as SpokenLine;
	const first = line('h', EQUALS, '0 is left out: rise 0 over run 0 has no value.');
	return covered(state) ? line(first, ' Shorter rulers appear after Check.') : first;
}

/** "x = 0.5, y = 0.25" or "w = 0, loss 9": the point on the curve at x. */
function pointOnCurve(f: CurveFunction, x: Fraction): SpokenLine {
	const y = curveValue(f, x);
	return f.id === 'loss' ? line(at('w', x), ', loss ', numberLine(y)) : line(at('x', x), ', ', valueAt('y', y));
}

/** Line A, the point. */
export function pointLine(state: CurveState): SpokenLine {
	const a = pointOf(state);
	if (state.stage === 'slide') {
		// The slide is drawn only on the Bowl, an exact curve.
		const y = evaluate(exactCurveFor(state), a);
		return line(`You sit ${numberText(a)} ${squares(a)} across, ${numberText(y)} ${squares(y)} up.`);
	}
	const f = curveFor(state);
	if (f.id === 'loss') return line('Loss at ', at('w', a), ': ', numberLine(curveValue(f, a)), '.');
	return line('Point: ', pointOnCurve(f, a), '.');
}

/** Line B, the ruler. */
export function rulerLine(state: CurveState): SpokenLine {
	if (state.stage === 'slide') {
		const r = ruler(exactCurveFor(state), pointOf(state), hOf(state));
		const up = `: ${numberText(r.slope)} up for every 1 across.`;
		if (r.run.numerator > 0) return line(`A pencil to ${numberText(r.end.x)} across climbs ${numberText(r.rise)} ${squares(r.rise)} in ${numberText(r.run)}${up}`);
		const drop = absoluteFraction(r.rise);
		return line(`A pencil back to ${numberText(r.end.x)} across drops ${numberText(drop)} ${squares(drop)} in ${numberText(absoluteFraction(r.run))}${up}`);
	}
	const r = curveRuler(curveFor(state), pointOf(state), hOf(state));
	const to = line('Ruler to ', at(variableOf(state), r.end.x), ': ');
	if (!showsRise(r)) return line(to, 'slope ', numberLine(r.slope), '.');
	return line(to, 'rise ', numberLine(r.rise), ' over run ', positionLine(r.run), ', slope ', numberLine(r.slope), '.');
}

/**
 * True when a ruler's rise is printed (spec rule 5): always when it is exact, else only from |h| = 0.25, since a float
 * rise of a shorter ruler keeps too few significant digits at 4 places.
 */
export function showsRise(r: BoardRuler): boolean {
	return r.rise.kind === 'exact' || compareFractions(absoluteFraction(r.run), RISE_SHOWN_FROM) >= 0;
}

/** The edge sentence, when the ruler's other end is off the board. */
export function edgeLine(state: CurveState): SpokenLine | null {
	const f = curveFor(state);
	const r = curveRuler(f, pointOf(state), hOf(state));
	if (!pointOffView(curveViewFor(state).view, r.end.x, r.end.y)) return null;
	if (state.stage === 'slide') return line("The pencil's other end is off the paper.");
	const height = f.id === 'loss' ? line(', loss ', numberLine(r.end.y)) : line(', ', valueAt('y', r.end.y));
	return {
		visible: `The ruler's other end, (${positionLine(r.end.x).visible}, ${numberLine(r.end.y).visible}), is off the board.`,
		spoken: line("The ruler's other end, at ", at(variableOf(state), r.end.x), height, ', is off the board.').spoken,
	};
}

/** " This ruler's slope, 2.01, is 0.01 above it." */
export function comparison(rulerSlope: BoardNumber, result: BoardMiss): SpokenLine {
	const start = line(" This ruler's slope, ", numberLine(rulerSlope), ', ');
	if (result.kind === 'matches') return line(start, 'matches it.');
	return line(start, 'is ', sizeLine(result.size), ` ${result.kind} it.`);
}

/** "rulers to the right give 1, rulers to the left give 0" */
const twoSides = (right: Fraction, left: Fraction) => line('rulers to the right give ', cornerSide(right), ', rulers to the left give ', cornerSide(left));

function lossDirection(slope: BoardNumber): SpokenLine {
	const sign = Math.sign(asFloat(slope));
	if (sign === 0) return line('Slope 0: the loss is flat here.');
	return line('Slope ', numberLine(slope), `: a step to the right ${sign < 0 ? 'lowers' : 'raises'} the loss.`);
}

/** Line C, in the Tangent and Slope curve stages only. */
export function tangentLine(state: CurveState): SpokenLine | null {
	if (hasOwnCopy(state)) return floatCopy.tangentLine(state);
	if (covered(state) || (state.stage !== 'tangent' && state.stage !== 'slope-curve')) return null;
	const f = curveFor(state);
	const name = curveNameFor(state);
	const a = pointOf(state);
	const slope = curveSlope(f, a);
	const where = pointAt(state);
	if (state.stage === 'slope-curve') {
		if (slope.kind === 'corner') {
			return line('Slope curve: ', name, ' has no slope at ', where, '. ', capitalized(twoSides(slope.right, slope.left)), '.');
		}
		return line('Slope curve: at ', where, ' the slope of ', name, ' is ', numberLine(slope.value), '.');
	}
	if (slope.kind === 'corner') return line('No tangent at ', where, ': ', twoSides(slope.right, slope.left), '.');
	const result = curveMiss(f, a, hOf(state));
	if (!result) throw new Error(`FunctionCurve: ${f.id} has a tangent at ${numberText(a)} but no miss`);
	const opening = f.id === 'loss' ? lossDirection(slope.value) : line('Tangent at ', where, ': slope ', numberLine(slope.value), '.');
	return line(opening, comparison(curveRuler(f, a, hOf(state)).slope, result));
}

const capitalized = (part: SpokenLine): SpokenLine => ({ visible: capitalize(part.visible), spoken: capitalize(part.spoken) });

/** The readout of "Lines under the corner", while it is on. */
export function cornerLineReadout(state: CurveState): SpokenLine | null {
	if (!state.linesOn) return null;
	const s = lineSlopeOf(state);
	switch (cornerLine(exactCurveFor(state), s)) {
		case 'under':
			return line('A line of slope ', num(s), ' through the corner stays on or below the curve everywhere.');
		case 'above-right':
			return line('Slope ', num(s), ': the line rises above the curve to the right of 0.');
		case 'above-left':
			return line('Slope ', num(s), ': the line rises above the curve to the left of 0.');
	}
}

/** Lines A and B, the edge sentence, line C and the corner-line readout, in that order. */
export function readoutLines(state: CurveState): readonly SpokenLine[] {
	return [pointLine(state), rulerLine(state), edgeLine(state), tangentLine(state), cornerLineReadout(state)].filter((entry): entry is SpokenLine => entry !== null);
}

export function noticeLine(state: CurveState): SpokenLine | null {
	switch (state.notice) {
		case null:
			return null;
		case 'slide-preset':
			return line('Showing Ruler: the slide picture is only for ', curveOf('bowl').name, '.');
		case 'slide-range':
			return line('Showing Ruler: the slide picture covers seats from ', at('x', pointValue(SLIDE_X_INDICES[0])), ' to ', at('x', pointValue(SLIDE_X_INDICES[1])), '.');
		case 'log-ladder':
			return line('Showing ', at('h', hOf(state)), ': rulers that reach ', at(variableOf(state), domainEdge(state)), ' or below are left out.');
	}
}

/** Where the curve's domain stops (log x: 0); throws on a curve with no domain, which never trims h. */
export function domainEdge(state: CurveState): Fraction {
	const f = curveFor(state);
	if (!isFloatCurve(f) || f.domain === null) throw new Error(`FunctionCurve: ${f.id} has no domain edge, so no ruler is left out`);
	return fraction(f.domain.above, 1);
}

/** The slopes of the pre-Check rulers at the question point: right side from longest to shortest, then the left side. */
function preCheckSlopes(state: CurveState): { right: readonly BoardNumber[]; left: readonly BoardNumber[] } {
	const { f, a } = questionPoint(state);
	const slopes = PRE_CHECK_H_INDICES.map((index) => ({ h: H_LADDER[index], slope: curveRuler(f, a, H_LADDER[index]).slope }));
	const right = slopes.filter((entry) => entry.h.numerator > 0).reverse();
	const left = slopes.filter((entry) => entry.h.numerator < 0);
	return { right: right.map((entry) => entry.slope), left: left.map((entry) => entry.slope) };
}

const listed = (values: readonly BoardNumber[]) => listLine(values).visible;

/** Check's verdict, or null while there is none. */
export function feedbackLine(state: CurveState): SpokenLine | null {
	if (hasOwnCopy(state)) return floatCopy.feedbackLine(state);
	const setup = setupOf(state);
	const { f, a, name } = questionPoint(state);
	if (setup.guess) {
		const answer = numberText(guessValue(setup.guess.answerIndex));
		const { right, left } = preCheckSlopes(state);
		const evidence = `Rulers to the right gave ${listed(right)}; rulers to the left gave ${listed(left)}. Both sides close in on ${answer}.`;
		if (state.answerShown) return line(`Here it is: ${answer}. ${evidence}`);
		if (state.checked) return line(`Yes, ${answer}. ${evidence}`);
		if (!state.missShown) return null;
		const nudge = canShowAnswer(state) ? ' You can now show the answer.' : '';
		return line(
			`Not yet: ${numberText(guessValue(state.guessIndex))} is not where the rulers close in. Compare a ruler to the right with one to the left: the slope at `,
			at(f.variable, a),
			` sits between them.${nudge}`,
		);
	}
	if (!state.checked) return null;
	const corner = curveSlope(f, a);
	if (corner.kind !== 'corner') throw new Error(`FunctionCurve: setup "${setup.id}" asks about a point with no corner`);
	const sides = line('Every ruler to the right gives ', cornerSide(corner.right), ' and every ruler to the left gives ', cornerSide(corner.left), ', however short');
	if (state.choice === setup.answerChoice) return line('Yes. ', sides, '. ', capitalized(name), ' has no single slope at ', at(f.variable, a), '.');
	return line('Not quite. ', sides, ', so there is no single slope at ', at(f.variable, a), '.');
}

/** The RefusalNote while Check waits for a choice. */
export function checkRefusal(state: CurveState): string | null {
	if (!setupOf(state).choices || state.checked || state.choice !== null) return null;
	return 'Pick One slope or Two different slopes first.';
}

/** The handwritten note, in the Tangent stage of ruler-to-tangent only. */
export function chalkNote(state: CurveState): { long: string; short: string } | null {
	if (covered(state) || !setupOf(state).guess || hasOwnCopy(state) || state.stage !== 'tangent') return null;
	return { long: "shorter ruler, closer to the curve's own tilt", short: 'shorter ruler, closer tilt' };
}

/** "Bowl: x squared at 1 is already showing.": said when a press of the preset in view changes nothing. */
export function alreadyShowingLine(id: RulerPresetId): string {
	const { label } = rulerPresetOf(id);
	return `${typeof label === 'string' ? label : label.spoken} is already showing.`;
}

export function presetsFor(state: CurveState): readonly { id: RulerPresetId; label: string | SpokenLine }[] {
	if (covered(state)) return [];
	return setupOf(state).presets.map((id) => ({ id, label: rulerPresetOf(id).label }));
}

/** The controls in the ruler family's tray, in tray order. */
export type RulerControlId = 'guess' | 'point' | 'h' | 'choice' | 'show-as' | 'check' | 'presets' | 'lines' | 'line-slope' | 'table';

/** The controls the tray draws now, in tray order: the answer controls before Check, the exploring ones after. */
export function controlsFor(state: CurveState): readonly RulerControlId[] {
	const setup = setupOf(state);
	const isCovered = covered(state);
	const drawn: readonly (readonly [RulerControlId, boolean])[] = [
		['guess', setup.guess !== null && isCovered],
		['point', !isCovered],
		['h', true],
		['choice', setup.choices !== null && isCovered],
		// A setup with its own copy draws no stage choice before Check: Ruler is its only stage then.
		['show-as', !isCovered || setup.copy === undefined],
		['check', true],
		['presets', presetsFor(state).length > 0],
		['lines', !isCovered && hasCornerLines(state.preset)],
		['line-slope', state.linesOn],
		['table', true],
	];
	return drawn.filter(([, shown]) => shown).map(([id]) => id);
}

// ---- Table view ----

/** True when the table compares each ruler with the tangent: Tangent or Slope curve, at a point that has one. */
export function tableShowsMiss(state: CurveState): boolean {
	if (covered(state) || (state.stage !== 'tangent' && state.stage !== 'slope-curve')) return false;
	return curveSlope(curveFor(state), pointOf(state)).kind === 'value';
}

export function tableHeaders(state: CurveState): { caption: SpokenLine; columns: readonly [string, string, string] } {
	const caption = line('Rulers of length h from ', pointAt(state), ' on ', curveNameFor(state));
	return { caption, columns: tableShowsMiss(state) ? ['h', 'Slope', 'Miss'] : ['h', 'Rise', 'Slope'] };
}

/** One row of the table; every cell is a spoken pair, so "−0.001" is read as "minus 0.001". */
export interface TableRow {
	hIndex: number;
	/** The ruler's length, with " (shown)" on the ruler the plane draws. */
	header: SpokenLine;
	cells: readonly [SpokenLine, SpokenLine];
}

const missCell = (result: BoardMiss): SpokenLine => (result.kind === 'matches' ? line('matches') : line(sizeLine(result.size), ` ${result.kind}`));

export function tableRows(state: CurveState): readonly TableRow[] {
	const f = curveFor(state);
	const a = pointOf(state);
	const withMiss = tableShowsMiss(state);
	return allowedHIndices(state).map((hIndex) => {
		const h = H_LADDER[hIndex];
		const r = curveRuler(f, a, h);
		const result = withMiss ? curveMiss(f, a, h) : null;
		const rise = showsRise(r) ? numberLine(r.rise) : line('not shown');
		const cells: readonly [SpokenLine, SpokenLine] = result ? [numberLine(r.slope), missCell(result)] : [rise, numberLine(r.slope)];
		return { hIndex, header: line(positionLine(h), hIndex === state.hIndex ? ' (shown)' : ''), cells };
	});
}

/**
 * A table any family's board shows inside its Table view (CurveTables.tsx): a caption, spoken column headers, and
 * rows of a spoken header and cells. A cell with `wraps` may break across lines; every other cell keeps to one.
 */
export interface CurveTable {
	caption: SpokenLine;
	columns: readonly SpokenLine[];
	rows: readonly { key: string; header: SpokenLine; cells: readonly { line: SpokenLine; wraps?: boolean }[] }[];
}

/** The ruler family's table: the frozen headers and rows as a CurveTable. */
export function rulerTable(state: CurveState): CurveTable {
	const headers = tableHeaders(state);
	return {
		caption: headers.caption,
		columns: headers.columns.map((column) => line(column)),
		rows: tableRows(state).map((row) => ({ key: String(row.hIndex), header: row.header, cells: row.cells.map((cell) => ({ line: cell })) })),
	};
}

/** The body of the Table view announcement, after the shared opening. */
export function tableFoldBody(state: CurveState): SpokenLine {
	if (hasOwnCopy(state)) return floatCopy.tableFoldBody(state) as SpokenLine;
	const count = allowedHIndices(state).length;
	const holds = tableShowsMiss(state) ? "their slope and how far each misses the tangent's slope" : 'their rise and slope';
	return line(`It lists the ${count} rulers from `, pointAt(state), `, with ${holds}.`);
}

// ---- Slider value text ----

export const guessFormat = (index: number): string => numberText(guessValue(index));
export const guessDescription = (index: number): string => `your slope ${num(guessValue(index)).spoken}`;

/** The guess slider's value text on the setup's own step; the published setups keep the frozen guessFormat itself. */
export function guessFormatFor(state: CurveState): (index: number) => string {
	const setup = setupOf(state);
	if (setup.guessStep === undefined) return guessFormat;
	return (index) => positionLine(setupGuessValue(setup, index)).visible;
}

/** The guess slider's spoken value, "your slope 1.25", on the setup's own step; the published setups keep guessDescription. */
export function guessDescriptionFor(state: CurveState): (index: number) => string {
	const setup = setupOf(state);
	if (setup.guessStep === undefined) return guessDescription;
	return (index) => `your slope ${positionLine(setupGuessValue(setup, index)).spoken}`;
}

export const hFormat = (state: CurveState) => (position: number): string => numberText(H_LADDER[allowedHIndices(state)[position]]);
export function hDescription(state: CurveState) {
	return (position: number): string => {
		const h = H_LADDER[allowedHIndices(state)[position]];
		const end = addFractions(pointOf(state), h);
		return line('h', EQUALS, positionLine(h), ', ruler to ', at(variableOf(state), end)).spoken;
	};
}

export const pointFormat = (xIndex: number): string => numberText(pointValue(xIndex));
export function pointDescription(state: CurveState) {
	return (xIndex: number): string => pointOnCurve(curveFor(state), pointValue(xIndex)).spoken;
}

export const lineSlopeFormat = (state: CurveState) => (index: number): string => numberText(lineSlopesOf(state.preset)[index]);
export const lineSlopeDescription = (state: CurveState) => (index: number): string => `line slope ${num(lineSlopesOf(state.preset)[index]).spoken}`;

// ---- Announcements ----

const spokenAll = (lines: readonly SpokenLine[]) => lines.map((entry) => entry.spoken).join(' ');

/** What the live region says when an interaction ends; null when the control speaks for itself (a radio). */
export function announcementFor(state: CurveState, action: Action): string | null {
	switch (action.type) {
		case 'guess': {
			const { f, a } = questionPoint(state);
			return line('Your slope at ', at(f.variable, a), ': ', num(setupGuessValue(setupOf(state), state.guessIndex)), '.').spoken;
		}
		case 'h':
			return spokenAll(readoutLines(state).slice(1));
		case 'point':
		case 'stage':
		case 'preset': {
			// A notice ("Showing Ruler: …") comes first, once, then every readout line.
			const notice = noticeLine(state);
			return spokenAll(notice ? [notice, ...readoutLines(state)] : readoutLines(state));
		}
		case 'check':
		case 'show-answer': {
			const refusal = state.refused ? checkRefusal(state) : null;
			if (refusal) return refusal;
			// Once checked, focus moves to the verdict, which is read there (decision 0019).
			return state.checked ? null : (feedbackLine(state)?.spoken ?? null);
		}
		case 'lines':
		case 'line-slope':
			return cornerLineReadout(state)?.spoken ?? null;
		case 'table':
			return tableFoldAnnouncement(action.open, tableFoldBody(state).spoken);
		case 'reset':
			return statusLine(state)?.spoken ?? null;
		case 'choice':
			return null;
	}
}
