// What one count-mode setup says, and the sentence parts the setups share (decision 0027). Each setup has one copy
// object (poissonCopy.ts, slicesCopy.ts, geometricCopy.ts); countDescribe.ts picks it and adds the refusals and announcements. Every
// number goes through chanceNumbers.ts.
import type { Fraction } from '../boardMath.ts';
import { plural } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { amountLine, chanceClause, chanceLine, chanceTableCell, expLine, factorialLine, positionText, powerLine, rootLine, sigmaLine, type ChanceValue } from './chanceNumbers.ts';
import type { CountPreset } from './countSetups.ts';
import { activePreset, countModelOf, countSetupOf, parameterOf, readsLump, unitOf, visibleGhost, type CountState } from './countState.ts';
import { gateVerdictLead } from './guessGate.ts';
import { presetById } from './sharedState.ts';
import { aside, chanceOf, EQUALS, LAMBDA, line, NO_BREAK_SPACE, OVER, SIGMA, TIMES, withValue } from './spokenParts.ts';
import type { Lump } from './supportAxis.ts';
import type { TableCell } from './tableCell.ts';

export interface CountTable {
	caption: SpokenLine;
	headers: readonly TableCell[];
	rows: readonly (readonly TableCell[])[];
}

type Say<T> = (state: CountState) => T;

/** The readouts of a covered chart are never asked for, so only `status` and the read pair's words speak while covered. */
export interface CountCopy {
	/** Spoken only: the figure's name, which calls each control what a screen reader hears. */
	boardLabel: Say<string>;
	status: Say<SpokenLine>;
	/** The text under the axis. */
	axisCaption: Say<string>;
	/**
	 * What a covered board says: the panel in the chart's place, and what a slider's move says while it stays covered (null
	 * when no slider moves then). Null when nothing ever covers the chart.
	 */
	cover: { panel: Say<string>; moved: Say<string> | null } | null;
	/** What the read pair points at, inside a sentence: "3 stars", "roll 4", "16 or more rolls". */
	readTarget: Say<string>;
	readButtons: Say<{ fewer: string; more: string }>;
	mean: Say<SpokenLine | null>;
	/** Asked for only while the spread shows. */
	spread: Say<SpokenLine | null>;
	tallest: Say<SpokenLine | null>;
	read: Say<SpokenLine>;
	/** The "More than" pair's words: its output, its buttons, and why it stops at each end. Null without the pair. */
	tail: {
		output: Say<string>;
		buttons: Say<{ fewer: string; more: string }>;
		first: Say<string>;
		last: Say<string>;
	} | null;
	/** The line after the read line: the longer wait on `first-six`, the gap from the Poisson on `stars-slices`. */
	closing: Say<SpokenLine | null>;
	verdict: Say<SpokenLine> | null;
	/**
	 * Under the verdict, on a preset the guess wasn't about: which preset the verdict was for and what this one does. Null
	 * on the preset the guess was about, and on a board whose verdict holds on every preset.
	 */
	verdictScope: Say<SpokenLine | null> | null;
	table: Say<CountTable>;
	/** The Table view announcement after its fixed opening. */
	tableBody: Say<SpokenLine>;
}

/** The unit's singular for an amount of exactly 1 ("1 star"), else its plural ("5.5 stars"). */
export function unitFor(state: CountState, value: Fraction): string {
	const unit = unitOf(state);
	return value.numerator === value.denominator ? unit.one : unit.many;
}

/** "5.5 stars", "1 star". */
export const amountOf = (state: CountState, value: Fraction): SpokenLine => line(amountLine(value), ' ', unitFor(state, value));

/** "3 stars", "1 roll". */
export function countOf(state: CountState, value: number): string {
	const unit = unitOf(state);
	return plural(value, unit.one, unit.many);
}

/** The chance of one value on the axis. */
export function barAt(state: CountState, value: number): ChanceValue {
	const chance = countModelOf(state).bars[value - countSetupOf(state).axis.first];
	if (!chance) throw new Error(`CountBoard: setup "${state.setupId}" has no bar for ${value}`);
	return chance;
}

export function lumpOf(state: CountState): { lump: Lump; chance: ChanceValue } {
	const { lump } = countSetupOf(state).axis;
	const { lump: chance } = countModelOf(state);
	if (!lump || !chance) throw new Error(`CountBoard: setup "${state.setupId}" has no "or more" column`);
	return { lump, chance };
}

/** "16 or more stars". */
export const lumpWords = (state: CountState): string => `${lumpOf(state).lump.words} ${unitOf(state).many}`;
/** "16-or-more", as it names its column. */
const lumpName = (state: CountState): string => lumpOf(state).lump.words.replaceAll(' ', '-');
/** "the 16-or-more column". */
export const lumpColumn = (state: CountState): string => `the ${lumpName(state)} column`;
/** "its 16-or-more column". */
export const itsLumpColumn = (state: CountState): string => `its ${lumpName(state)} column`;
/** "16 or more", with no unit after it. */
export const lumpFrom = (state: CountState): string => lumpOf(state).lump.words;

/** "1 to 15": the value columns before the "K or more" one. */
export function valueSpan(state: CountState): string {
	const { first, last } = countSetupOf(state).axis;
	return `${first} to ${last}`;
}

/** "6": the dial value the gate starts to cover the chart from. */
export function coverFrom(state: CountState): string {
	const { dial, gate } = countSetupOf(state);
	if (gate?.cover.kind !== 'dial-from') throw new Error(`CountBoard: setup "${state.setupId}" covers from no dial position`);
	return positionText(dial.values[gate.cover.index]);
}

// ---- Star counts (poisson-rate and stars-slices) ----

/** "e^(−3) × 3³/3!"; at 0 the factors after e are 1, so only "e^(−3)" is written. */
export function poissonFormula(rate: Fraction, k: number): SpokenLine {
	return k === 0 ? expLine(rate) : line(expLine(rate), TIMES, powerLine(rate, k), OVER, factorialLine(k));
}

/** What the read pair points at on a star count: "3 stars", or "16 or more stars". */
export const starTarget = (state: CountState): string => (readsLump(state) ? lumpWords(state) : countOf(state, state.read));

/**
 * "Tallest bar: 3 stars, P(X = 3) ≈ 0.2241." or "Tallest bars: 2 and 3 stars, each P ≈ 0.2240.", led by `lead` ("Tallest",
 * "The Poisson's tallest"). `chanceAt` gives the chance of a value; two tied values share one.
 */
export function tallestSentence(state: CountState, lead: string, values: readonly number[], chanceAt: (value: number) => ChanceValue): SpokenLine {
	const chance = chanceAt(values[0]);
	if (values.length > 1) {
		const each: SpokenLine = { visible: `each P ${chanceClause(chance).visible}`, spoken: `each with a chance of ${chanceLine(chance).spoken}` };
		return line(`${lead} bars: ${values[0]} and ${values[1]} ${unitOf(state).many}, `, each, '.');
	}
	const { variable } = countSetupOf(state).axis;
	return line(`${lead} bar: ${countOf(state, values[0])}, `, withValue(chanceOf(variable, '=', values[0]), chanceClause(chance)), '.');
}

// ---- Spread ----

/** "Standard deviation: σ = √3 ≈ 1.7321 stars." */
export const deviationSentence = (state: CountState, variance: Fraction): SpokenLine =>
	line('Standard deviation: ', SIGMA, EQUALS, rootLine(variance), ' ', unitFor(state, variance), '.');

export const presetNamed = (state: CountState, id: string): CountPreset => presetById(countSetupOf(state).presets, id, `CountBoard: setup "${state.setupId}"`);

/** The state's name in a comparison: its preset, or "λ = 5.5", spoken as the dial says it. */
function stateName(state: CountState): SpokenLine {
	const preset = activePreset(state);
	return preset ? preset.label : line(LAMBDA, { visible: ' = ', spoken: ' ' }, amountLine(parameterOf(state)));
}

export function ghostLine(state: CountState): SpokenLine | null {
	const ghost = visibleGhost(state);
	if (!ghost) return null;
	const now = countModelOf(state).variance;
	return line('Before: ', sigmaLine(ghost.variance), aside(presetNamed(state, ghost.preset).label), '. Now: ', sigmaLine(now), aside(stateName(state)), '.');
}

// ---- Verdict ----

/** The verdict after Check: "Yes, roll 1." for the answer, else "Not quite:" and why that pick is wrong, then the same facts. */
export function verdictWith(state: CountState, whyNot: Readonly<Record<string, string | SpokenLine>>, facts: SpokenLine): SpokenLine {
	const { gate } = countSetupOf(state);
	if (!gate || state.guess === null) throw new Error(`CountBoard: setup "${state.setupId}" has no guess to answer`);
	const lead = gateVerdictLead(gate, state.guess);
	if (state.guess === gate.answer) return line(lead, ' ', facts);
	const why = whyNot[state.guess];
	if (!why) throw new Error(`CountBoard: setup "${state.setupId}" doesn't say why "${state.guess}" is wrong`);
	return line(lead, ' ', why, ' ', facts);
}

// ---- Table ----

/** One row per value and the last for the lump, each with its chance. */
export function chanceRows(state: CountState): TableCell[][] {
	const { first } = countSetupOf(state).axis;
	const { lump, chance } = lumpOf(state);
	// On a narrow screen "16 or more" may break before "or" only.
	const lumpHeader: SpokenLine = { visible: lump.words.replace('or more', `or${NO_BREAK_SPACE}more`), spoken: lump.words };
	return [...countModelOf(state).bars.map((bar, index) => [String(first + index), chanceTableCell(bar)]), [lumpHeader, chanceTableCell(chance)]];
}
