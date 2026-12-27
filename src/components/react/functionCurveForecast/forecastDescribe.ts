// Every sentence the honest-forecast board shows or speaks, as { visible, spoken } pairs. Before Check nothing names
// another rule, the tangent, the honest forecast or where the average is lowest (scanned in check-boards, kept room
// included). Every number goes through numbers.ts, and "≈" marks the log rule's rounded charges.
// Design and reasoning: decision 0036.
import { compareFractions, fraction, fractionSign, multiplyFractions, subtractFractions, type Fraction } from '../boardMath.ts';
import { plural } from '../boardText.ts';
import { ROUNDED_VALUES_NOTE, numberCell, type CurveTable } from '../functionCurve/curveTable.ts';
import { exactNumber, numberLine, positionLine } from '../functionCurve/numbers.ts';
import { TIMES, line, rowHeaderLine, spokenAll } from '../functionCurve/rulerText.ts';
import { canShowAnswer } from '../guided/guided.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { TABLE_FOLD_LABEL, tableFoldAnnouncement } from '../guided/tableFold.ts';
import { averageOf, chargeOf, lowestOf, slopeOf, type Rule } from './forecastModel.ts';
import { FORECAST_SETUP, chanceAt, forecastAt, guessAt } from './forecastSetups.ts';
import { allowedForecasts, chanceOf, forecastCovered, forecastOf, type ForecastAction, type ForecastState } from './forecastState.ts';

/** A live line (guided/LiveLines.tsx) that always keeps its room; null while it says nothing. */
export interface KeptLine {
	id: string;
	line: SpokenLine | null;
	longest: readonly string[];
}

const ONE = fraction(1, 1);
const PLUS: SpokenLine = { visible: ' + ', spoken: ', plus ' };
const EQUALS: SpokenLine = { visible: ' = ', spoken: ', equals ' };

// ---- Control names ----

export const FORECAST_LABELS = {
	forecast: 'Forecast q',
	guess: 'Your best forecast',
	chance: 'Chance of rain',
	rule: 'Rule',
	rules: { absolute: 'Absolute', squared: 'Squared', log: 'Log' } satisfies Record<Rule, string>,
	tangent: 'Tangent',
	check: 'Check',
	showAnswer: 'Show the answer',
} as const;

export type ForecastSliderKey = 'forecast' | 'guess' | 'chance';
export type ForecastControlId = ForecastSliderKey | 'rule' | 'tangent' | 'check' | 'table';

/** What a screen reader calls each control, a group's name before its buttons. Every name is the words on screen. */
export const controlNames: Readonly<Record<ForecastControlId, readonly string[]>> = {
	forecast: [FORECAST_LABELS.forecast],
	guess: [FORECAST_LABELS.guess],
	chance: [FORECAST_LABELS.chance],
	rule: [FORECAST_LABELS.rule, ...FORECAST_SETUP.rules.map((rule) => FORECAST_LABELS.rules[rule])],
	tangent: [FORECAST_LABELS.tangent],
	check: [FORECAST_LABELS.check, FORECAST_LABELS.showAnswer],
	table: [TABLE_FOLD_LABEL],
};

/** The controls the tray draws now, in tray order. */
export const controlsFor = (state: ForecastState): readonly ForecastControlId[] =>
	forecastCovered(state) ? ['forecast', 'guess', 'check', 'table'] : ['forecast', 'chance', 'rule', 'tangent', 'table'];

// ---- Around the plane ----

const STATUS = line(
	`It rains on 7 days in 10. Which forecast has the smallest average charge? Try forecasts from 0.5 to 0.8, then set your answer with ${FORECAST_LABELS.guess}, anywhere from 0 to 1, and press ${FORECAST_LABELS.check}.`,
);

export const statusLine = (state: ForecastState): SpokenLine | null => (forecastCovered(state) ? STATUS : null);

/** "with a 0.7 chance of rain" */
const withChance = (p: Fraction): SpokenLine => line('with a ', positionLine(p), ' chance of rain');

export function boardLabel(state: ForecastState): SpokenLine {
	const forecasts = forecastCovered(state) ? 'one forecast q at a time' : 'each forecast q';
	const opening = line(`The average charge for ${forecasts} under the ${state.rule} rule, `, withChance(chanceOf(state)), '.');
	if (forecastCovered(state)) return line(opening, ` Choose the forecast with the ${FORECAST_LABELS.forecast} slider, set ${FORECAST_LABELS.guess}, then press ${FORECAST_LABELS.check}.`);
	return line(opening, ` Move the point with the ${FORECAST_LABELS.forecast} slider and pick a rule with the ${FORECAST_LABELS.rule} buttons.`);
}

/** The charge if it rains and if it stays dry, as each rule writes it in q. */
const CHARGES: Readonly<Record<Rule, { rain: SpokenLine; dry: SpokenLine }>> = {
	absolute: { rain: { visible: '1 − q', spoken: '1 minus q' }, dry: line('q') },
	squared: { rain: { visible: '(1 − q)²', spoken: '1 minus q, squared,' }, dry: { visible: 'q²', spoken: 'q squared' } },
	log: { rain: { visible: '−log q', spoken: 'minus log q' }, dry: { visible: '−log(1 − q)', spoken: 'minus log of 1 minus q' } },
};

const ruleLineOf = (rule: Rule): SpokenLine =>
	line(`${FORECAST_LABELS.rules[rule]} rule: the charge is `, CHARGES[rule].rain, ' if it rains and ', CHARGES[rule].dry, ' if it stays dry.');

export const ruleLine = (state: ForecastState): SpokenLine => ruleLineOf(state.rule);

/** Where this rule's average is lowest: at the honest forecast, at an end, or nowhere in particular. */
function lowestLineOf(rule: Rule, p: Fraction): SpokenLine {
	const lowest = lowestOf(rule, p);
	const opening = line('With a ', positionLine(p), ' chance of rain, ');
	if (lowest === 'everywhere') return line(opening, 'every forecast has the same average, ', numberLine(averageOf(rule, p, p)), '.');
	const place = compareFractions(lowest, p) === 0 ? ', the honest forecast.' : line(', not at the honest ', positionLine(p), '.');
	return line(opening, 'the average is lowest at ', positionLine(lowest), place);
}

/** Null before Check: it is the answer. */
export const lowestLine = (state: ForecastState): SpokenLine | null => (forecastCovered(state) ? null : lowestLineOf(state.rule, chanceOf(state)));

/** Under the rule buttons while Log is on: why its slider has no 0 and no 1. */
export const logNote = (state: ForecastState): SpokenLine | null => (state.rule === 'log' ? line('0 and 1 are left out: there a wrong forecast costs without limit.') : null);

// ---- Readouts ----

/** "Forecast 0.6. Rain: charge 0.4. Dry: charge 0.6." */
const chargesLineOf = (rule: Rule, q: Fraction): SpokenLine =>
	line('Forecast ', positionLine(q), '. Rain: charge ', numberLine(chargeOf(rule, q, 'rain')), '. Dry: charge ', numberLine(chargeOf(rule, q, 'dry')), '.');

/** The days a chance is about: 0.7 is 7 wet days in 10. */
const DAYS = 10;
const wetDaysOf = (p: Fraction): number => multiplyFractions(p, fraction(DAYS, 1)).numerator;
const wetDaysText = (wetDays: number): string => plural(wetDays, 'wet day', 'wet days');

/**
 * "Average over 7 wet days and 3 dry: 0.7 × 0.4 + 0.3 × 0.6 = 0.46." Under the log rule it gives only the average,
 * because a reader who multiplied the rounded charges could get another fourth place.
 */
function averageLineOf(rule: Rule, q: Fraction, p: Fraction): SpokenLine {
	const wetDays = wetDaysOf(p);
	const opening = `Average over ${wetDaysText(wetDays)} and ${DAYS - wetDays} dry: `;
	const average = numberLine(averageOf(rule, q, p));
	if (rule === 'log') return line(opening, average, '.');
	const rain = line(positionLine(p), TIMES, numberLine(chargeOf(rule, q, 'rain')));
	const dry = line(positionLine(subtractFractions(ONE, p)), TIMES, numberLine(chargeOf(rule, q, 'dry')));
	return line(opening, rain, PLUS, dry, EQUALS, average, '.');
}

function tangentLineOf(rule: Rule, q: Fraction, p: Fraction): SpokenLine {
	const slope = slopeOf(rule, q, p);
	const direction = fractionSign(slope);
	const slopeText = numberLine(exactNumber(slope));
	if (rule === 'absolute') {
		const everywhere = line('Tangent: slope ', slopeText, ' at every forecast');
		if (direction === 0) return line(everywhere, ', because this line is flat.');
		return line(everywhere, `. ${direction < 0 ? 'Higher' : 'Lower'} always averages less.`);
	}
	const opening = line('Tangent at forecast ', positionLine(q), ': slope ', slopeText);
	if (direction === 0) return line(opening, ', the lowest point.');
	return line(opening, `. A slightly ${direction < 0 ? 'higher' : 'lower'} forecast averages less.`);
}

/** The charges and the average at this forecast, then the tangent's slope while its switch is on. */
export function readoutLines(state: ForecastState): readonly SpokenLine[] {
	const { rule, tangentOn } = state;
	const [q, p] = [forecastOf(state), chanceOf(state)];
	const lines = [chargesLineOf(rule, q), averageLineOf(rule, q, p)];
	return tangentOn ? [...lines, tangentLineOf(rule, q, p)] : lines;
}

// ---- The room the live lines keep ----

/** Every wording, for a line whose letters differ in width, where the longest text needn't be the widest. */
const everyWording = (lines: readonly SpokenLine[]): readonly string[] => [...new Set(lines.map(({ visible }) => visible))];

type KeptId = 'rule' | 'lowest' | 'charges' | 'average' | 'tangent';
type KeptRoom = Readonly<Record<KeptId, readonly string[]>>;

// The readouts' rooms are written out, because working them out from every rule, forecast and chance held a slow phone up
// for over half a second. Each holds one text for each form a line can take, texts that differ only in their numbers, with
// the longest word of that form in every place, so a text may be one the line never says. "≈" makes a form of its own,
// since the mono font lacks it. check-boards works the rooms out again and compares.

/** Before Check: the four forecasts on offer under the opening rule and chance. The other two lines wait for Check. */
const COVERED_ROOM: KeptRoom = {
	rule: everyWording([ruleLineOf(FORECAST_SETUP.openingRule)]),
	lowest: [],
	charges: ['Forecast 0.5. Rain: charge 0.5. Dry: charge 0.5.'],
	average: ['Average over 7 wet days and 3 dry: 0.7 × 0.5 + 0.3 × 0.5 = 0.46.'],
	tangent: [],
};

/** After it: all the rules and chances at once, so no slider or rule button moves as the reader goes between them. */
const OPEN_ROOM: KeptRoom = {
	rule: everyWording(FORECAST_SETUP.rules.map(ruleLineOf)),
	lowest: everyWording(FORECAST_SETUP.rules.flatMap((rule) => FORECAST_SETUP.chances.map((p) => lowestLineOf(rule, p)))),
	charges: ['Forecast 0.05. Rain: charge 0.9025. Dry: charge 0.0025.', 'Forecast 0.05. Rain: charge ≈ 2.9957. Dry: charge ≈ 0.0513.'],
	average: [
		'Average over 1 wet day and 9 dry: 0.1 × 0.9025 + 0.9 × 0.0025 = 0.0925.',
		'Average over 2 wet days and 8 dry: 0.2 × 0.9025 + 0.8 × 0.0025 = 0.1825.',
		'Average over 1 wet day and 9 dry: ≈ 0.3457.',
		'Average over 2 wet days and 8 dry: ≈ 0.6402.',
	],
	tangent: [
		'Tangent: slope 0.8 at every forecast. Lower always averages less.',
		'Tangent: slope 0 at every forecast, because this line is flat.',
		'Tangent: slope −0.2 at every forecast. Higher always averages less.',
		'Tangent at forecast 0.05: slope −0.625. A slightly higher forecast averages less.',
		'Tangent at forecast 0.1: slope 0, the lowest point.',
		'Tangent at forecast 0.15: slope 0.625. A slightly lower forecast averages less.',
		'Tangent at forecast 0.05: slope −100/19 ≈ −11.5789. A slightly higher forecast averages less.',
		'Tangent at forecast 0.15: slope 100/91 ≈ 17.8947. A slightly lower forecast averages less.',
	],
};

function keptLines(state: ForecastState, lines: readonly (readonly [KeptId, SpokenLine | null])[]): readonly KeptLine[] {
	const room = forecastCovered(state) ? COVERED_ROOM : OPEN_ROOM;
	return lines.flatMap(([id, text]) => (text === null ? [] : [{ id, line: text, longest: room[id] }]));
}

/** Above the plane, what the rule does: the rule line, and after Check where its average is lowest. */
export const statusLiveLines = (state: ForecastState): readonly KeptLine[] => keptLines(state, [['rule', ruleLine(state)], ['lowest', lowestLine(state)]]);

/**
 * Under the plane, what this forecast costs. After Check the tangent's line keeps its room while the switch is off: without
 * it the tray would move up by that line, and a second tap on Tangent would land on Reset.
 */
export function readoutLiveLines(state: ForecastState): readonly KeptLine[] {
	const [charges, average, tangent = null] = readoutLines(state);
	const lines = keptLines(state, [['charges', charges], ['average', average], ['tangent', tangent]]);
	return forecastCovered(state) || tangent ? lines : [...lines, { id: 'tangent', line: null, longest: OPEN_ROOM.tangent }];
}

// ---- Check ----

// The question is about one rule and one chance, so the numbers in its answers are written out, and check-boards proves them.
const VERDICT_EVIDENCE =
	'Under the absolute rule with a 0.7 chance of rain, each 0.1 you add saves 0.1 on 7 days in 10 and costs 0.1 on only 3. So the average keeps falling, to 0.3 at a forecast of 1. That rule pays for overstating.';

/** The guess that repeats the chance of rain, and the highest forecast the reader could try, both in tenths. */
const CHANCE_GUESS = FORECAST_SETUP.openingChanceIndex;
const HIGHEST_TRIED_GUESS = 8;

/** What to look at next. A guess from the highest forecast on up saw which way the average goes, and stopped early. */
function missLine(guessIndex: number): SpokenLine {
	const guess = positionLine(guessAt(guessIndex));
	const opening = line('Not yet: ', guess);
	if (guessIndex === CHANCE_GUESS) return line(opening, ' is the chance of rain, but a forecast of 0.8 has a smaller average charge, 0.38 against 0.42. Which way is it going?');
	const notHere = line(opening, ' is not where the average charge is smallest. ');
	if (guessIndex >= HIGHEST_TRIED_GUESS) return line(notHere, 'From 0.5 to 0.8 each 0.1 you add lowers it by 0.04. Does anything in the rule make that stop at ', guess, '?');
	return line(notHere, 'It is 0.42 at 0.7 and 0.38 at 0.8: which way is it going?');
}

/** Check's verdict, or null while there is none. A miss is about the guess that was checked, wherever the slider is now. */
export function feedbackLine(state: ForecastState): SpokenLine | null {
	if (state.checked) return line(state.answerShown ? 'Here it is: ' : 'Yes, ', positionLine(guessAt(FORECAST_SETUP.guess.answerIndex)), `. ${VERDICT_EVIDENCE}`);
	if (state.missedGuess === null) return null;
	return line(missLine(state.missedGuess), canShowAnswer(state) ? ' You can now show the answer.' : '');
}

// ---- Table view ----

const TWENTIETHS_IN_A_TENTH = 2;

/** The rows: the four forecasts on offer before Check, then the tenths and the forecast on show. */
const tableForecasts = (state: ForecastState): readonly number[] =>
	allowedForecasts(state).filter((index) => index % TWENTIETHS_IN_A_TENTH === 0 || index === state.forecastIndex);

export function forecastTable(state: ForecastState): CurveTable {
	const { rule } = state;
	const p = chanceOf(state);
	return {
		caption: line(`Charges under the ${rule} rule, `, withChance(p)),
		columns: ['Forecast', 'Rain', 'Dry', 'Average'].map((name) => line(name)),
		rows: tableForecasts(state).map((index) => {
			const q = forecastAt(index);
			return {
				key: String(index),
				header: rowHeaderLine(q, index === state.forecastIndex),
				cells: [chargeOf(rule, q, 'rain'), chargeOf(rule, q, 'dry'), averageOf(rule, q, p)].map(numberCell),
			};
		}),
		fitBox: true,
	};
}

/** The body of the Table view announcement, after the shared opening. Only the log rule's values are rounded. */
export function tableFoldBody(state: ForecastState): SpokenLine {
	const lists = `It lists the charge if it rains, the charge if it stays dry and the average for each of ${tableForecasts(state).length} forecasts.`;
	return line(lists, state.rule === 'log' ? ROUNDED_VALUES_NOTE : '');
}

// ---- Slider value text ----

/** A slider's readout and its aria-valuetext, by the slider's position. */
export interface SliderTexts {
	format: (position: number) => string;
	describe: (position: number) => string;
}

/** The value alone: each slider's name already says whose value it is. */
const valueTexts = (valueAt: (position: number) => Fraction): SliderTexts => ({
	format: (position) => positionLine(valueAt(position)).visible,
	describe: (position) => positionLine(valueAt(position)).spoken,
});

/** The Forecast slider's positions count the forecasts on offer; the other two count tenths. */
export const sliderTexts = (state: ForecastState): Readonly<Record<ForecastSliderKey, SliderTexts>> => ({
	forecast: valueTexts((position) => forecastAt(allowedForecasts(state)[position])),
	guess: valueTexts(guessAt),
	chance: { ...valueTexts(chanceAt), describe: (position) => `${positionLine(chanceAt(position)).spoken}, ${wetDaysText(wetDaysOf(chanceAt(position)))} in ${DAYS}` },
});

// ---- Announcements ----

/** "The log rule leaves out 1, so the forecast moved to 0.95." */
function noticeLine(state: ForecastState): SpokenLine | null {
	if (state.notice === null) return null;
	return line(`The log rule leaves out ${state.notice === 'from-0' ? 0 : 1}, so the forecast moved to `, positionLine(forecastOf(state)), '.');
}

/** Said when a press on the rule already on changes nothing. */
export const alreadyShowingLine = (rule: Rule): string => `${FORECAST_LABELS.rules[rule]} is already showing.`;

/** What the live region says when an interaction ends; null when nothing needs saying. `state` is the state after it. */
export function announcementFor(state: ForecastState, action: ForecastAction): string | null {
	switch (action.type) {
		case 'guess':
			return line(`${FORECAST_LABELS.guess}: `, positionLine(guessAt(state.guessIndex)), '.').spoken;
		case 'forecast':
			return spokenAll(readoutLines(state));
		case 'chance': {
			// The charges at this forecast don't hang on the chance.
			const [, average, tangent = null] = readoutLines(state);
			return spokenAll([average, lowestLine(state), tangent].filter((text) => text !== null));
		}
		case 'rule': {
			// The charges and the tangent wait on the board: with them a press would speak for too long.
			const [, average] = readoutLines(state);
			return spokenAll([noticeLine(state), ruleLine(state), lowestLine(state), average].filter((text) => text !== null));
		}
		case 'tangent': {
			// Off says nothing more: the switch itself says so.
			const [, , tangent] = readoutLines(state);
			return tangent?.spoken ?? null;
		}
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
