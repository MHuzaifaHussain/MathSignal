// Every sentence the area boards show or speak, as { visible, spoken } pairs. strips-to-area: before Check nothing
// names the area: no "integral", "exactly", "close in", "5/16", "0.3125", "area is", "Middle" or "Area from" (scanned
// in check-boards); after Check the gap and middle lines measure the strips against it, and the Area stage gives it.
// area-so-far: before Check nothing says where the area so far grows fastest ("fastest" only in the question), and
// nothing says "never falls", "per unit", "climbs", "slope" or "levels off". Every number goes through numbers.ts.
// Design and reasoning: decision 0026 (spec "Setup strips-to-area", "Setup area-so-far").
import { absoluteFraction, compareFractions, divideFractions, fraction, multiplyFractions, subtractFractions, type Fraction } from '../boardMath.ts';
import { plural, terminatesWithin } from '../boardText.ts';
import { canShowAnswer } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { areaSoFar, stripRows, stripTotal, type StripRule } from './area.ts';
import {
	AREA_PRESETS,
	FASTEST_ANSWER,
	HILL_ENDS,
	HILL_TOP,
	PRE_CHECK_STRIPS,
	STRIPS_GUESS,
	STRIPS_SETUP,
	STRIP_COUNTS,
	TO_PRESET,
	TO_STEP,
	TO_STOPS,
	stripsGuessValue,
	type AreaPreset,
	type AreaPresetId,
} from './areaSetups.ts';
import { allowedStrips, allowedTo, areaPresetOf, stripCountOf, stripsCovered, toOf, type AreaAction, type AreaStage, type AreaState, type StripsState, type ToState } from './areaState.ts';
import type { CurveTable } from './curveTable.ts';
import { areaBetween, evaluate, type ExactFunction } from './functions.ts';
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
function stripsSentence(state: StripsState): SpokenLine {
	const preset = areaPresetOf(state);
	return line(`The ${preset.noun} `, preset.curve.name, ' ', fromTo(preset), ` under ${stripsOf(stripCountOf(state))} with heights at ${HEIGHTS_AT[state.rule]}.`);
}

// ---- Status, board label ----

function stripsStatusLine(state: StripsState): SpokenLine | null {
	if (!stripsCovered(state)) return null;
	const preset = questionPreset();
	return line(`Find the area under the ${preset.noun} `, fromTo(preset), ': try strips, set your guess, then press Check.');
}

function stripsBoardLabel(state: StripsState): SpokenLine {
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
export function totalLine(state: StripsState): SpokenLine {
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
export function gapLine(state: StripsState): SpokenLine | null {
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
export function areaLine(state: StripsState): SpokenLine | null {
	if (stripsCovered(state) || state.stage !== 'area') return null;
	const preset = areaPresetOf(state);
	const exact = areaOf(preset);
	const fractionToo = terminatesWithin(exact, EXACT_DECIMAL_PLACES) && exact.denominator > 1 ? line(', that is ', fractionLine(exact)) : '';
	return line('Area ', fromTo(preset), ': ', num(exact), fractionToo, '.');
}

/** The total (or middle) line, the gap line, and in the Area stage the area. */
function stripsReadoutLines(state: StripsState): readonly SpokenLine[] {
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
function stripsFeedbackLine(state: StripsState): SpokenLine | null {
	if (state.answerShown) return line('Here it is: ', answerLine(), '. ', verdictEvidence());
	if (state.checked) return line('Yes, ', answerLine(), '. ', verdictEvidence());
	if (!state.missShown) return null;
	const nudge = canShowAnswer(state) ? ' You can now show the answer.' : '';
	const guess = positionLine(stripsGuessValue(state.guessIndex));
	return line('Not yet: ', guess, ' is not the area. It lies between the left-edge and right-edge totals for the same strips; ', bracket(), '.', nudge);
}

// ---- Controls ----

function stripsPresetsFor(state: StripsState): readonly { id: AreaPresetId; label: SpokenLine }[] {
	if (stripsCovered(state)) return [];
	return Object.values(AREA_PRESETS).map((preset) => ({ id: preset.id, label: preset.label }));
}

/** "Bowl: x squared from 0 to 2 is already showing.": said when a press of the preset in view changes nothing. */
export const alreadyShowingLine = (id: AreaPresetId): string => `${AREA_PRESETS[id].label.spoken} is already showing.`;

export type AreaControlId = 'guess' | 'strips' | 'rule' | 'to' | 'choice' | 'show-as' | 'check' | 'presets' | 'table';

/** The controls the tray draws now, in tray order: the guess before Check; Show as and the presets after. */
function stripsControlsFor(state: StripsState): readonly AreaControlId[] {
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
const stripsStageAllowed = (state: StripsState) => (stage: AreaStage): boolean => stage === 'strips' || (stage === 'area' && !stripsCovered(state));

// ---- Table view ----

const wrapsWhenRounded = (value: SpokenLine): { line: SpokenLine; wraps?: boolean } => (value.visible.includes('≈') ? { line: value, wraps: true } : { line: value });

function stripsAreaTable(state: StripsState): CurveTable {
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
function stripsTableFoldBody(state: StripsState): SpokenLine {
	const n = stripCountOf(state);
	if (n > LISTED_STRIPS) return line(`It gives the total only: strips are listed one by one up to ${LISTED_STRIPS}.`);
	return line(n === 1 ? 'It lists the 1 strip with its height, then the total.' : `It lists the ${n} strips with their heights, then the total.`);
}

// ---- Slider value text ----

export const guessFormat = (index: number): string => positionLine(stripsGuessValue(index)).visible;
/** The guess states only its own value ("your area 0.3125"), so the spoiler scans may exempt it. */
export const guessDescription = (index: number): string => `your area ${positionLine(stripsGuessValue(index)).spoken}`;

export const stripsFormat = (state: StripsState) => (position: number): string => String(STRIP_COUNTS[allowedStrips(state)[position]]);
export const stripsDescription = (state: StripsState) => (position: number): string => stripsOf(STRIP_COUNTS[allowedStrips(state)[position]]);

// ---- Announcements ----

const spokenAll = (lines: readonly SpokenLine[]) => lines.map((entry) => entry.spoken).join(' ');

/** What the live region says when an interaction ends; null when the control speaks for itself or focus moves. */
function stripsAnnouncementFor(state: StripsState, action: AreaAction): string | null {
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
		case 'to':
		case 'choice':
			throw new Error(`FunctionCurveArea: strips-to-area has no "${action.type}" action`);
	}
}

// ---- area-so-far ----

export const TO_LABELS = {
	to: 'To',
	choice: 'The area so far grows fastest',
	choices: {
		'near-0': { visible: 'Near 0, where the hill starts', spoken: 'Near 0, where the hill starts' },
		top: { visible: "At the hill's top, x = 4/3", spoken: "At the hill's top, x equals 4 over 3" },
		'near-2': { visible: 'Near 2, where the hill ends', spoken: 'Near 2, where the hill ends' },
	},
	showAs: 'Show as',
	stages: { area: 'Area', 'area-so-far': 'Area-so-far curve' },
	check: 'Check',
	showAnswer: 'Show the answer',
	refusal: 'Pick where the area so far grows fastest first.',
	/** The lower panel's name and the plane's mark at the hill's top. */
	panel: 'area so far',
	top: 'top',
} as const;

const hill = (): ExactFunction => TO_PRESET.curve;
const soFarAt = (to: Fraction): Fraction => areaSoFar(hill(), to);
const heightAt = (to: Fraction): Fraction => evaluate(hill(), to);
const isTop = (to: Fraction): boolean => compareFractions(to, HILL_TOP) === 0;
const isStop = (value: Fraction): boolean => TO_STOPS.some((stop) => compareFractions(stop, value) === 0);

/** "The hill y = ¾x²(2 − x) shaded from 0 to 0.5." */
const shadedSentence = (state: ToState): SpokenLine => line(`The ${TO_PRESET.noun} `, hill().name, ' shaded from ', positionLine(TO_PRESET.from), ' to ', positionLine(toOf(state)), '.');

function toStatusLine(state: ToState): SpokenLine | null {
	if (!stripsCovered(state)) return null;
	return line('Slide To and watch the shaded area, then choose where the area so far grows fastest and press Check.');
}

function toBoardLabel(state: ToState): SpokenLine {
	if (stripsCovered(state)) return line(shadedSentence(state), ' Move To with the To slider, then answer the question below and press Check.');
	return line(shadedSentence(state), ' Move To with the To slider.');
}

/** Line A: "Area from 0 to 0.5: 0.05078125." */
export function soFarLine(state: ToState): SpokenLine {
	return line('Area from ', positionLine(TO_PRESET.from), ' to ', positionLine(toOf(state)), ': ', num(soFarAt(toOf(state))), '.');
}

/** At the top, after Check: "The hill is 8/9 ≈ 0.8889 tall at 4/3, its top: the area-so-far curve climbs fastest here." */
const topLine = (to: Fraction): SpokenLine => line('The hill is ', num(heightAt(to)), ' tall at ', positionLine(to), ', its top: the area-so-far curve climbs fastest here.');

/** In the Area stage: "The hill is 0.28125 tall at 0.5.", none where the hill is 0, and the top sentence at 4/3. */
export function heightLine(state: ToState): SpokenLine | null {
	if (state.stage !== 'area') return null;
	const to = toOf(state);
	if (isTop(to)) return topLine(to);
	const height = heightAt(to);
	if (height.numerator === 0) return null;
	return line('The hill is ', num(height), ' tall at ', positionLine(to), '.');
}

/** In the Area-so-far curve stage: how fast the curve climbs at To, which is the hill's height there. */
export function climbLine(state: ToState): SpokenLine | null {
	if (stripsCovered(state) || state.stage !== 'area-so-far') return null;
	const to = toOf(state);
	if (isTop(to)) return topLine(to);
	if (compareFractions(to, HILL_ENDS[0]) === 0) return line('At ', positionLine(to), " the area-so-far curve starts flat: the hill's height there is ", num(heightAt(to)), '.');
	if (compareFractions(to, HILL_ENDS[1]) === 0) return line('At ', positionLine(to), ' the hill ends: the area-so-far curve levels off at ', num(soFarAt(to)), '.');
	return line('At ', positionLine(to), ' the area-so-far curve climbs ', num(heightAt(to)), " per unit: the hill's height there.");
}

/** In the Area-so-far curve stage, at the half stops only: what the last half step added, and its average rate. */
export function stepLine(state: ToState): SpokenLine | null {
	if (stripsCovered(state) || state.stage !== 'area-so-far') return null;
	const to = toOf(state);
	const from = subtractFractions(to, TO_STEP);
	if (!isStop(from)) return null;
	const added = subtractFractions(soFarAt(to), soFarAt(from));
	return line('The step from ', positionLine(from), ' to ', positionLine(to), ' adds ', num(added), ': on average ', num(divideFractions(added, TO_STEP)), ' per unit.');
}

function toReadoutLines(state: ToState): readonly SpokenLine[] {
	return [soFarLine(state), heightLine(state), climbLine(state), stepLine(state)].filter((entry): entry is SpokenLine => entry !== null);
}

/** The one-shot verdict ("Yes." passes, decision 0026), or null before Check. */
function toFeedbackLine(state: ToState): SpokenLine | null {
	if (!state.checked) return null;
	const why = line("A small step to the right adds a thin strip whose area is about the hill's height there times the step, so the area so far grows fastest where the hill is tallest, at ", positionLine(HILL_TOP));
	if (state.choice === FASTEST_ANSWER) return line('Yes. ', why, ', and more slowly after it, but it never falls.');
	return line('Not quite. ', why, '. It never falls.');
}

/** The RefusalNote while Check waits for a choice. */
export function checkRefusal(state: AreaState): string | null {
	if (state.setupId !== 'area-so-far' || state.checked || state.choice !== null) return null;
	return TO_LABELS.refusal;
}

function toControlsFor(state: ToState): readonly AreaControlId[] {
	const covered = stripsCovered(state);
	const drawn: readonly (readonly [AreaControlId, boolean])[] = [
		['to', true],
		['choice', covered],
		['show-as', !covered],
		['check', true],
		['table', true],
	];
	return drawn.filter(([, shown]) => shown).map(([id]) => id);
}

const toStageAllowed = (state: ToState) => (stage: AreaStage): boolean => stage === 'area' || (stage === 'area-so-far' && !stripsCovered(state));

function toTable(state: ToState): CurveTable {
	const caption = line('Area under ', hill().name, ' from ', positionLine(TO_PRESET.from), ' to each stop');
	const rows = allowedTo(state).map((index) => {
		const to = TO_STOPS[index];
		return { key: String(index), header: positionLine(to), cells: [wrapsWhenRounded(num(soFarAt(to))), wrapsWhenRounded(num(heightAt(to)))] };
	});
	return { caption, columns: [line('To'), line('Area so far'), line('Height')], rows };
}

const toTableFoldBody = (state: ToState): SpokenLine => line(`It lists the area so far and the hill's height at each of the ${allowedTo(state).length} stops.`);

export const toFormat = (state: ToState) => (position: number): string => positionLine(TO_STOPS[allowedTo(state)[position]]).visible;
export const toDescription = (state: ToState) => (position: number): string => `to ${positionLine(TO_STOPS[allowedTo(state)[position]]).spoken}`;

function toAnnouncementFor(state: ToState, action: AreaAction): string | null {
	switch (action.type) {
		case 'to':
		case 'stage':
			return spokenAll(toReadoutLines(state));
		case 'choice':
			// The radio speaks for itself.
			return null;
		case 'check':
		case 'show-answer':
			// A refused Check says why; once checked, focus moves to the verdict, which is read there (decision 0019).
			return state.refused ? checkRefusal(state) : null;
		case 'table':
			return tableFoldAnnouncement(action.open, toTableFoldBody(state).spoken);
		case 'reset':
			return toStatusLine(state)?.spoken ?? null;
		case 'strips':
		case 'rule':
		case 'guess':
		case 'preset':
			throw new Error(`FunctionCurveArea: area-so-far has no "${action.type}" action`);
	}
}

// ---- Both setups: what the island calls ----

export const statusLine = (state: AreaState): SpokenLine | null => (state.setupId === 'area-so-far' ? toStatusLine(state) : stripsStatusLine(state));
export const boardLabel = (state: AreaState): SpokenLine => (state.setupId === 'area-so-far' ? toBoardLabel(state) : stripsBoardLabel(state));
export const readoutLines = (state: AreaState): readonly SpokenLine[] => (state.setupId === 'area-so-far' ? toReadoutLines(state) : stripsReadoutLines(state));
export const feedbackLine = (state: AreaState): SpokenLine | null => (state.setupId === 'area-so-far' ? toFeedbackLine(state) : stripsFeedbackLine(state));
export const presetsFor = (state: AreaState): readonly { id: AreaPresetId; label: SpokenLine }[] => (state.setupId === 'area-so-far' ? [] : stripsPresetsFor(state));
export const controlsFor = (state: AreaState): readonly AreaControlId[] => (state.setupId === 'area-so-far' ? toControlsFor(state) : stripsControlsFor(state));
/** True while the stage is one the reader may choose: Area (strips-to-area) and the Area-so-far curve wait for Check. */
export const stageAllowed = (state: AreaState): ((stage: AreaStage) => boolean) => (state.setupId === 'area-so-far' ? toStageAllowed(state) : stripsStageAllowed(state));
export const areaTable = (state: AreaState): CurveTable => (state.setupId === 'area-so-far' ? toTable(state) : stripsAreaTable(state));
/** The body of the Table view announcement, after the shared opening. */
export const tableFoldBody = (state: AreaState): SpokenLine => (state.setupId === 'area-so-far' ? toTableFoldBody(state) : stripsTableFoldBody(state));
/** What the live region says when an interaction ends; null when the control speaks for itself or focus moves. */
export const announcementFor = (state: AreaState, action: AreaAction): string | null => (state.setupId === 'area-so-far' ? toAnnouncementFor(state, action) : stripsAnnouncementFor(state, action));
