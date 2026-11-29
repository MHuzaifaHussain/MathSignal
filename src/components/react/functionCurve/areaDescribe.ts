// Every sentence the strips board shows or speaks, as { visible, spoken } pairs. Before Check nothing names the area:
// no "integral", "exactly", "close in", "5/16", "0.3125", "area is", "Middle" or "Area from" (scanned in
// check-boards); after Check the gap and middle lines measure the strips against it, and the Area stage gives it.
// Every number goes through numbers.ts. Design and reasoning: decision 0026 (spec "Setup strips-to-area").
import { absoluteFraction, compareFractions, fraction, multiplyFractions, subtractFractions, type Fraction } from '../boardMath.ts';
import { plural, terminatesWithin } from '../boardText.ts';
import { canShowAnswer } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { stripRows, stripTotal, type StripRule } from './area.ts';
import { AREA_PRESETS, PRE_CHECK_STRIPS, STRIPS_GUESS, STRIPS_SETUP, STRIP_COUNTS, stripsGuessValue, type AreaPreset, type AreaPresetId } from './areaSetups.ts';
import { allowedStrips, areaPresetOf, stripCountOf, stripsCovered, type AreaAction, type AreaStage, type AreaState } from './areaState.ts';
import type { CurveTable } from './describe.ts';
import { areaBetween, evaluate } from './functions.ts';
import { EXACT_DECIMAL_PLACES, FLOAT_DECIMAL_PLACES, exactNumber, fractionLine, listLine, numberLine, positionLine } from './numbers.ts';
import { line } from './rulerText.ts';

const num = (value: Fraction): SpokenLine => numberLine(exactNumber(value));
const TIMES: SpokenLine = { visible: ' × ', spoken: ' times ' };
/** A gap smaller than half the last place rounds to 0.0000, so the middle line names it as a bare fraction ("just 1/32768"). */
const HALF_LAST_PLACE = fraction(1, 2 * 10 ** FLOAT_DECIMAL_PLACES);
/** The table lists strips one by one up to this many, then gives the total only. */
const LISTED_STRIPS = 8;

export const AREA_LABELS = {
	strips: 'Strips',
	rule: 'Strip height',
	rules: { left: 'Left edge', right: 'Right edge', middle: 'Middle' },
	showAs: 'Show as',
	stages: { strips: 'Strips', area: 'Area' },
	// No "=" in the name, so no spokenLabel (critic round 2).
	guess: 'Your area from 0 to 1',
	check: 'Check',
	showAnswer: 'Show the answer',
	presets: 'Area presets',
	presetsCaption: 'Areas',
} as const;

const HEIGHTS_AT: Readonly<Record<StripRule, string>> = { left: 'left edges', right: 'right edges', middle: 'middles' };

// ---- The parts of a sentence ----

/** "4 strips" or "1 strip". */
const stripsOf = (n: number): string => plural(n, 'strip', 'strips');
const stripWidth = (preset: AreaPreset, n: number): Fraction => multiplyFractions(subtractFractions(preset.to, preset.from), fraction(1, n));
const fromTo = (preset: AreaPreset): SpokenLine => line('from ', positionLine(preset.from), ' to ', positionLine(preset.to));
const totalOf = (preset: AreaPreset, n: number, rule: StripRule): Fraction => stripTotal(preset.curve, preset.from, preset.to, n, rule);
const areaOf = (preset: AreaPreset): Fraction => areaBetween(preset.curve, preset.from, preset.to);
const questionPreset = (): AreaPreset => AREA_PRESETS[STRIPS_SETUP.questionPreset];

/** "The hill y = ¾x²(2 − x) from 0 to 1 under 4 strips with heights at left edges." */
function stripsSentence(state: AreaState): SpokenLine {
	const preset = areaPresetOf(state);
	return line(`The ${preset.noun} `, preset.curve.name, ' ', fromTo(preset), ` under ${stripsOf(stripCountOf(state))} with heights at ${HEIGHTS_AT[state.rule]}.`);
}

// ---- Status, board label ----

export function statusLine(state: AreaState): SpokenLine | null {
	if (!stripsCovered(state)) return null;
	const preset = questionPreset();
	return line(`Find the area under the ${preset.noun} `, fromTo(preset), ': try strips, set your guess, then press Check.');
}

export function boardLabel(state: AreaState): SpokenLine {
	if (stripsCovered(state)) return line(stripsSentence(state), ` Choose the strips with the Strips slider and Strip height, set ${AREA_LABELS.guess}, then press Check.`);
	if (state.stage === 'area') {
		const preset = areaPresetOf(state);
		return line(`The ${preset.noun} `, preset.curve.name, ' with the area ', fromTo(preset), ' shaded.');
	}
	return line(stripsSentence(state), ' Choose the strips with the Strips slider and Strip height.');
}

// ---- Readouts ----

/** The gap between the middle total and the area: an exact decimal, "p/q ≈ d", or "just p/q" when it rounds to 0. */
function gapSize(gap: Fraction): SpokenLine {
	if (!terminatesWithin(gap, EXACT_DECIMAL_PLACES) && compareFractions(gap, HALF_LAST_PLACE) < 0) return line('just ', fractionLine(gap));
	return num(gap);
}

/** The strips' total: "4 strips, 0.25 wide, heights at left edges: total 0.22265625.", or the middle line. */
export function totalLine(state: AreaState): SpokenLine {
	const preset = areaPresetOf(state);
	const n = stripCountOf(state);
	const total = totalOf(preset, n, state.rule);
	if (state.rule !== 'middle') return line(`${stripsOf(n)}, `, positionLine(stripWidth(preset, n)), ` wide, heights at ${HEIGHTS_AT[state.rule]}: total `, num(total), '.');
	const miss = subtractFractions(areaOf(preset), total);
	const order = compareFractions(miss, fraction(0, 1));
	if (order === 0) throw new Error(`FunctionCurveArea: ${preset.id}'s middle strips at n = ${n} match the area, which no sentence covers`);
	return line(`${stripsOf(n)}, heights at middles: total `, num(total), ', ', gapSize(absoluteFraction(miss)), ` ${order > 0 ? 'below' : 'above'} the area.`);
}

/**
 * After Check, on left or right edges: the right total minus the left one, which telescopes to (f(b) − f(a)) × width.
 * Read in the order that makes it positive; equal ends make the totals equal.
 */
export function gapLine(state: AreaState): SpokenLine | null {
	if (stripsCovered(state) || state.rule === 'middle') return null;
	const preset = areaPresetOf(state);
	const n = stripCountOf(state);
	const width = stripWidth(preset, n);
	const difference = subtractFractions(totalOf(preset, n, 'right'), totalOf(preset, n, 'left'));
	const ends = subtractFractions(evaluate(preset.curve, preset.to), evaluate(preset.curve, preset.from));
	if (compareFractions(difference, multiplyFractions(ends, width)) !== 0) throw new Error(`FunctionCurveArea: ${preset.id}'s totals at n = ${n} do not telescope`);
	const order = compareFractions(difference, fraction(0, 1));
	if (order === 0) return line('The two totals are equal: the curve is ', num(evaluate(preset.curve, preset.from)), ' at both ends.');
	const opening = order > 0 ? 'Right-edge total minus left-edge total: ' : 'Left-edge total minus right-edge total: ';
	return line(opening, num(absoluteFraction(difference)), ', that is ', num(absoluteFraction(ends)), TIMES, positionLine(width), '.');
}

/** In the Area stage: "Area from 0 to 1: 0.3125, that is 5/16.", the fraction only when it says more than the decimal. */
export function areaLine(state: AreaState): SpokenLine | null {
	if (stripsCovered(state) || state.stage !== 'area') return null;
	const preset = areaPresetOf(state);
	const exact = areaOf(preset);
	const fractionToo = terminatesWithin(exact, EXACT_DECIMAL_PLACES) && exact.denominator > 1 ? line(', that is ', fractionLine(exact)) : '';
	return line('Area ', fromTo(preset), ': ', num(exact), fractionToo, '.');
}

/** The total (or middle) line, the gap line, and in the Area stage the area. */
export function readoutLines(state: AreaState): readonly SpokenLine[] {
	return [totalLine(state), gapLine(state), areaLine(state)].filter((entry): entry is SpokenLine => entry !== null);
}

// ---- Check ----

const preCheckTotals = (rule: StripRule): Fraction[] => PRE_CHECK_STRIPS.map((n) => totalOf(questionPreset(), n, rule));
const answerLine = (): SpokenLine => positionLine(stripsGuessValue(STRIPS_GUESS.answerIndex));

function verdictEvidence(): SpokenLine {
	const left = listLine(preCheckTotals('left').map(exactNumber));
	const right = listLine(preCheckTotals('right').map(exactNumber));
	return line('Left-edge strips gave ', left, '; right-edge strips gave ', right, '. Both close in on ', answerLine(), '.');
}

/** "with 4 strips, between 0.22265625 and 0.41015625": the most strips before Check, low total first. */
function bracket(): SpokenLine {
	const n = PRE_CHECK_STRIPS[PRE_CHECK_STRIPS.length - 1];
	const [low, high] = [totalOf(questionPreset(), n, 'left'), totalOf(questionPreset(), n, 'right')].sort(compareFractions);
	return line(`with ${stripsOf(n)}, between `, num(low), ' and ', num(high));
}

/** Check's verdict, or null while there is none. */
export function feedbackLine(state: AreaState): SpokenLine | null {
	if (state.answerShown) return line('Here it is: ', answerLine(), '. ', verdictEvidence());
	if (state.checked) return line('Yes, ', answerLine(), '. ', verdictEvidence());
	if (!state.missShown) return null;
	const nudge = canShowAnswer(state) ? ' You can now show the answer.' : '';
	const guess = positionLine(stripsGuessValue(state.guessIndex));
	return line('Not yet: ', guess, ' is not the area. It lies between the left-edge and right-edge totals for the same strips; ', bracket(), '.', nudge);
}

// ---- Controls ----

export function presetsFor(state: AreaState): readonly { id: AreaPresetId; label: SpokenLine }[] {
	if (stripsCovered(state)) return [];
	return Object.values(AREA_PRESETS).map((preset) => ({ id: preset.id, label: preset.label }));
}

/** "Bowl: x squared from 0 to 2 is already showing.": said when a press of the preset in view changes nothing. */
export const alreadyShowingLine = (id: AreaPresetId): string => `${AREA_PRESETS[id].label.spoken} is already showing.`;

export type AreaControlId = 'guess' | 'strips' | 'rule' | 'show-as' | 'check' | 'presets' | 'table';

/** The controls the tray draws now, in tray order: the guess before Check; Show as and the presets after. */
export function controlsFor(state: AreaState): readonly AreaControlId[] {
	const covered = stripsCovered(state);
	const drawn: readonly (readonly [AreaControlId, boolean])[] = [
		['guess', covered],
		['strips', true],
		['rule', true],
		['show-as', !covered],
		['check', true],
		['presets', !covered],
		['table', true],
	];
	return drawn.filter(([, shown]) => shown).map(([id]) => id);
}

/** True while the stage is one the reader may choose: Area waits for Check. */
export const stageAllowed = (state: AreaState) => (stage: AreaStage): boolean => stage === 'strips' || !stripsCovered(state);

// ---- Table view ----

const wrapsWhenRounded = (value: SpokenLine): { line: SpokenLine; wraps?: boolean } => (value.visible.includes('≈') ? { line: value, wraps: true } : { line: value });

export function areaTable(state: AreaState): CurveTable {
	const preset = areaPresetOf(state);
	const n = stripCountOf(state);
	const width = line(n === 1 ? '' : 'each ', positionLine(stripWidth(preset, n)), ' wide');
	const caption = line(`${stripsOf(n)} under `, preset.curve.name, ' ', fromTo(preset), ', ', width, `, heights at ${HEIGHTS_AT[state.rule]}`);
	const listed = n <= LISTED_STRIPS ? stripRows(preset.curve, preset.from, preset.to, n, state.rule) : [];
	const rows = listed.map((row, index) => ({ key: String(index), header: line(positionLine(row.from), ' to ', positionLine(row.to)), cells: [wrapsWhenRounded(num(row.height))] }));
	const total = { key: 'total', header: line('Total'), cells: [wrapsWhenRounded(num(totalOf(preset, n, state.rule)))] };
	return { caption, columns: [line('Strip'), line('Height')], rows: [...rows, total] };
}

/** The body of the Table view announcement, after the shared opening. */
export function tableFoldBody(state: AreaState): SpokenLine {
	const n = stripCountOf(state);
	if (n > LISTED_STRIPS) return line(`It gives the total only: strips are listed one by one up to ${LISTED_STRIPS}.`);
	return line(n === 1 ? 'It lists the 1 strip with its height, then the total.' : `It lists the ${n} strips with their heights, then the total.`);
}

// ---- Slider value text ----

export const guessFormat = (index: number): string => positionLine(stripsGuessValue(index)).visible;
/** The guess states only its own value ("your area 0.3125"), so the spoiler scans may exempt it. */
export const guessDescription = (index: number): string => `your area ${positionLine(stripsGuessValue(index)).spoken}`;

export const stripsFormat = (state: AreaState) => (position: number): string => String(STRIP_COUNTS[allowedStrips(state)[position]]);
export const stripsDescription = (state: AreaState) => (position: number): string => stripsOf(STRIP_COUNTS[allowedStrips(state)[position]]);

// ---- Announcements ----

const spokenAll = (lines: readonly SpokenLine[]) => lines.map((entry) => entry.spoken).join(' ');

/** What the live region says when an interaction ends; null when the control speaks for itself or focus moves. */
export function announcementFor(state: AreaState, action: AreaAction): string | null {
	switch (action.type) {
		case 'guess':
			return `${AREA_LABELS.guess}: ${positionLine(stripsGuessValue(state.guessIndex)).spoken}.`;
		case 'strips':
		case 'rule':
		case 'stage':
		case 'preset':
			return spokenAll(readoutLines(state));
		case 'check':
		case 'show-answer':
			// Once checked, focus moves to the verdict, which is read there (decision 0019).
			return state.checked ? null : (feedbackLine(state)?.spoken ?? null);
		case 'table':
			return tableFoldAnnouncement(action.open, tableFoldBody(state).spoken);
		case 'reset':
			return statusLine(state)?.spoken ?? null;
	}
}
