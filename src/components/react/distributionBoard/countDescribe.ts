// Every sentence the count mode shows or speaks, as { visible, spoken } pairs built from state (decision 0027), so the
// visible text and the live region can't drift. Every number goes through chanceNumbers.ts. Plain Unicode, no KaTeX:
// "e^(−3) × 3³/3!" / "e to the minus 3, times 3 to the power 3, over 3 factorial".
import { squareRoot, type Fraction } from '../boardMath.ts';
import { plural } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { tableFoldAnnouncement } from '../guided/tableFold.ts';
import { amountLine, chanceClause, chanceLine, chanceTableCell, expLine, factorialLine, floatChance, powerLine, rootLine, ROUNDED_TABLE_SENTENCE, sizeLine, type ChanceValue } from './chanceNumbers.ts';
import type { CountPreset, CountSetupId } from './countSetups.ts';
import { activePreset, countModelOf, countSetupOf, parameterOf, readsLump, visibleGhost, type CountAction, type CountRefusal, type CountState } from './countState.ts';
import { aside, chanceOf, EQUALS, LAMBDA, line, MU, OVER, SIGMA, TIMES, withValue } from './spokenParts.ts';
import type { Lump } from './supportAxis.ts';
import type { TableCell } from './tableCell.ts';

/** The board's control names. Sentences that name a control quote these. */
export const COUNT_LABELS = {
	read: 'Read the bar for',
	spread: 'Show the spread',
	presets: 'Presets',
} as const;

/** Spoken only: the figure's name, which calls each control what a screen reader hears. */
const BOARD_LABELS: Readonly<Record<CountSetupId, string>> = {
	'poisson-rate':
		'Star counts with an average count lambda you set, with the mean marked and the 16-or-more column hatched. Set it with the Average count lambda slider, turn on the spread, and switch presets to compare how far the count spreads.',
};

/** What each `poisson-rate` preset counts: stars at an hourly rate, over a window. */
const PRESET_WINDOWS: Readonly<Record<string, { hourly: number; window: string }>> = {
	'two-an-hour': { hourly: 2, window: 'one hour' },
	'shooting-stars': { hourly: 3, window: 'one hour' },
	'two-hours': { hourly: 3, window: 'two hours' },
	'eight-an-hour': { hourly: 8, window: 'one hour' },
};

const NO_BREAK_SPACE = '\u00a0';

/** The unit's singular for an amount of exactly 1 ("1 star"), else its plural ("5.5 stars"). */
function unitFor(state: CountState, value: Fraction): string {
	const { unit } = countSetupOf(state).axis;
	return value.numerator === value.denominator ? unit.one : unit.many;
}

const amountOf = (state: CountState, value: Fraction): SpokenLine => line(amountLine(value), ' ', unitFor(state, value));

function countOf(state: CountState, value: number): string {
	const { unit } = countSetupOf(state).axis;
	return plural(value, unit.one, unit.many);
}

function lumpOf(state: CountState): { lump: Lump; chance: ChanceValue } {
	const { lump } = countSetupOf(state).axis;
	const { lump: chance } = countModelOf(state);
	if (!lump || !chance) throw new Error(`CountBoard: setup "${state.setupId}" has no "or more" column`);
	return { lump, chance };
}

/** "16 or more stars". */
const lumpWords = (state: CountState): string => `${lumpOf(state).lump.words} ${countSetupOf(state).axis.unit.many}`;

/** What the read pair points at: "3 stars", or "16 or more stars". */
const readTarget = (state: CountState): string => (readsLump(state) ? lumpWords(state) : countOf(state, state.read));

// ---- Status and board label ----

const lambdaEquals = (state: CountState): SpokenLine => line(LAMBDA, EQUALS, amountLine(parameterOf(state)));

export function statusLine(state: CountState): SpokenLine {
	const preset = activePreset(state);
	if (!preset) return line(lambdaEquals(state), ': on average ', amountOf(state, parameterOf(state)), ' in the count.');
	const { hourly, window } = PRESET_WINDOWS[preset.id];
	return line(`Stars at ${hourly} an hour on average, counted for ${window}: `, lambdaEquals(state), '.');
}

export const boardLabel = (state: CountState): string => BOARD_LABELS[state.setupId];

// ---- Read pair ----

export const readOutput = (state: CountState): string => `Reading the bar for ${readTarget(state)}.`;

export function readButtonName(state: CountState, direction: 1 | -1): string {
	return `${direction < 0 ? 'Fewer' : 'More'} ${countSetupOf(state).axis.unit.many}`;
}

export function refusalText(state: CountState, refusal: CountRefusal): string {
	switch (refusal) {
		case 'read-first':
			return 'This is the first bar.';
		case 'read-last':
			return `This is the last bar: ${lumpWords(state)}.`;
	}
}

/** "e^(−3) × 3³/3!"; at 0 the factors after e are 1, so only "e^(−3)" is written. */
function poissonFormula(rate: Fraction, k: number): SpokenLine {
	return k === 0 ? expLine(rate) : line(expLine(rate), TIMES, powerLine(rate, k), OVER, factorialLine(k));
}

export function readLine(state: CountState): SpokenLine {
	const { axis } = countSetupOf(state);
	if (readsLump(state)) {
		const { lump, chance } = lumpOf(state);
		return line(readTarget(state), ': ', withValue(chanceOf(axis.variable, lump.relation, lump.from), chanceClause(chance)), '.');
	}
	const formula = line(chanceOf(axis.variable, '=', state.read), EQUALS, poissonFormula(parameterOf(state), state.read));
	return line(readTarget(state), ': ', withValue(formula, chanceClause(countModelOf(state).bars[state.read - axis.first])), '.');
}

// ---- Readouts ----

export function meanLine(state: CountState): SpokenLine {
	return line('Mean: ', MU, EQUALS, LAMBDA, EQUALS, amountOf(state, countModelOf(state).mean), '.');
}

export function spreadLine(state: CountState): SpokenLine | null {
	if (!state.spreadShown) return null;
	const { variance } = countModelOf(state);
	return line('Variance: ', LAMBDA, EQUALS, amountLine(variance), '. Standard deviation: ', SIGMA, EQUALS, rootLine(variance), ' ', unitFor(state, variance), '.');
}

/** "σ ≈ 1.4142" / "sigma about 1.4142", "σ = 2" / "sigma equals 2". */
function sigmaValue(variance: Fraction): SpokenLine {
	const root = squareRoot(variance);
	return root.exact ? line(SIGMA, EQUALS, amountLine(root.value)) : line(SIGMA, ' ', sizeLine(floatChance(root.value)));
}

function presetNamed(state: CountState, id: string): CountPreset {
	const found = countSetupOf(state).presets.find((preset) => preset.id === id);
	if (!found) throw new Error(`CountBoard: setup "${state.setupId}" has no preset "${id}"`);
	return found;
}

/** The state's name in a comparison: its preset, or "λ = 5.5", spoken as the dial says it. */
function stateName(state: CountState): SpokenLine {
	const preset = activePreset(state);
	return preset ? preset.label : line(LAMBDA, { visible: ' = ', spoken: ' ' }, amountLine(parameterOf(state)));
}

export function ghostLine(state: CountState): SpokenLine | null {
	const ghost = visibleGhost(state);
	if (!ghost) return null;
	const now = countModelOf(state).variance;
	return line('Before: ', sigmaValue(ghost.variance), aside(presetNamed(state, ghost.preset).label), '. Now: ', sigmaValue(now), aside(stateName(state)), '.');
}

export function tallestLine(state: CountState): SpokenLine {
	const { axis } = countSetupOf(state);
	const { bars, tallest } = countModelOf(state);
	const chance = bars[tallest[0] - axis.first];
	if (tallest.length === 1) return line(`Tallest bar: ${countOf(state, tallest[0])}, `, withValue(chanceOf(axis.variable, '=', tallest[0]), chanceClause(chance)), '.');
	const each: SpokenLine = { visible: `each P ${chanceClause(chance).visible}`, spoken: `each with a chance of ${chanceLine(chance).spoken}` };
	return line(`Tallest bars: ${tallest[0]} and ${tallest[1]} ${axis.unit.many}, `, each, '.');
}

/** The readouts under the chart, in 0018's order for a spread board: mean, spread, ghost, tallest, read. */
export function readoutLines(state: CountState): SpokenLine[] {
	return [meanLine(state), spreadLine(state), ghostLine(state), tallestLine(state), readLine(state)].filter((found) => found !== null);
}

/** The text under the axis. */
export const axisCaption = (state: CountState): string => `Number of ${countSetupOf(state).axis.unit.many}`;

// ---- Table ----

export interface CountTable {
	caption: SpokenLine;
	headers: readonly TableCell[];
	rows: readonly (readonly TableCell[])[];
}

export function tableOf(state: CountState): CountTable {
	const { axis } = countSetupOf(state);
	const { lump, chance } = lumpOf(state);
	// On a narrow screen "16 or more" may break before "or" only.
	const lumpHeader: SpokenLine = { visible: lump.words.replace('or more', `or${NO_BREAK_SPACE}more`), spoken: lump.words };
	return {
		caption: line('Chances of each star count, ', lambdaEquals(state)),
		headers: ['Stars', 'Chance'],
		rows: [...countModelOf(state).bars.map((bar, index) => [String(axis.first + index), chanceTableCell(bar)]), [lumpHeader, chanceTableCell(chance)]],
	};
}

/** The Table view announcement after its fixed opening. */
export function tableFoldBody(state: CountState): SpokenLine {
	const { axis } = countSetupOf(state);
	return line(`It lists the chances of ${axis.first} to ${axis.last} ${axis.unit.many} and of ${lumpOf(state).lump.words}; together they add up to 1. `, ROUNDED_TABLE_SENTENCE);
}

// ---- Announcements ----

export const alreadyShowingLine = (state: CountState, presetId: string): string => `${presetNamed(state, presetId).label.spoken} is already showing.`;

const spokenSentences = (...lines: readonly (SpokenLine | null)[]): string => lines.flatMap((found) => (found ? [found.spoken] : [])).join(' ');

/** What the live region says once `action` has led to `state`. */
export function countAnnouncement(state: CountState, action: CountAction): string {
	switch (action.type) {
		case 'dial':
			return spokenSentences(statusLine(state), readLine(state));
		case 'read':
			return state.refusal ? refusalText(state, state.refusal) : readLine(state).spoken;
		case 'spread':
			return spreadLine(state)?.spoken ?? 'Spread hidden.';
		case 'preset':
			return spokenSentences(statusLine(state), meanLine(state), ghostLine(state));
		case 'table':
			return tableFoldAnnouncement(action.open, tableFoldBody(state).spoken);
		case 'reset':
			return 'Board reset.';
	}
}
