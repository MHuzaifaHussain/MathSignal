// What the geometric boards say (decision 0027): T counts the tries up to and including the first success, and p = 1/m.
// `first-six` rolls a fair die and asks which roll is the most likely; `geometric-memory` asks what the chance is after
// misses, and shows the answer as the starting chart moved over.
import { addFractions, fraction, type Fraction } from '../boardMath.ts';
import { capitalize } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { amountLine, chanceClause, chanceTableCell, powerLine, ratioLine, ROUNDED_TABLE_SENTENCE, type ChanceValue } from './chanceNumbers.ts';
import { amountOf, barAt, chanceRows, countOf, deviationSentence, itsLumpColumn, lumpColumn, lumpOf, lumpWords, valueSpan, verdictWith, type CountCopy } from './countCopy.ts';
import { bigCompare, bigFraction, geometricTail } from './countFamilies.ts';
import type { Trial } from './countSetups.ts';
import { activePreset, countModelOf, countSetupOf, parameterOf, readsLump, unitOf, type CountState } from './countState.ts';
import type { TableCell } from './tableCell.ts';
import { byFormula, chanceOf, EQUALS, line, MU, PAUSE, PLUS, TIMES, withValue } from './spokenParts.ts';

// ---- Formulas ----

/** "1/6", the chance of a success; p is always written as its fraction. */
const hit = (p: Fraction): SpokenLine => ratioLine(p.numerator, p.denominator);
/** "5/6", the chance of a miss. */
const miss = (p: Fraction): SpokenLine => ratioLine(p.denominator - p.numerator, p.denominator);

/** "(5/6)³", and "5/6" for one miss. */
const missesInARow = (p: Fraction, misses: number): SpokenLine => (misses === 1 ? miss(p) : powerLine(miss(p), misses));

/** The chance named, then the misses before try k and the success on it: "P(T = 4) = (5/6)³ × 1/6 = 125/1296 ≈ 0.0965". */
function successOn(name: SpokenLine, p: Fraction, k: number, chance: ChanceValue): SpokenLine {
	if (k === 1) return withValue(name, chanceClause(chance));
	return byFormula(name, line(missesInARow(p, k - 1), TIMES, hit(p)), chanceClause(chance));
}

/** The chance named, then so many misses in a row: "P(T > 3) = (5/6)³ = 125/216 ≈ 0.5787". One miss is its own value. */
function allMissed(name: SpokenLine, p: Fraction, misses: number): SpokenLine {
	const chance = chanceClause(geometricTail(p, misses));
	return misses < 2 ? withValue(name, chance) : byFormula(name, missesInARow(p, misses), chance);
}

// ---- Lines both boards share ----

/** "roll 4", or "16 or more rolls". */
const tryTarget = (state: CountState): string => (readsLump(state) ? lumpWords(state) : `${unitOf(state).one} ${state.read}`);

function tryButtons(state: CountState): { fewer: string; more: string } {
	const { one } = unitOf(state);
	return { fewer: `Earlier ${one}`, more: `Later ${one}` };
}

/** "Roll 4: P(T = 4) = (5/6)³ × 1/6 = 125/1296 ≈ 0.0965", with no period. */
function readFromStart(state: CountState): SpokenLine {
	const { variable } = countSetupOf(state).axis;
	const p = parameterOf(state);
	const target = `${capitalize(tryTarget(state))}: `;
	if (!readsLump(state)) return line(target, successOn(chanceOf(variable, '=', state.read), p, state.read, barAt(state, state.read)));
	const { lump } = lumpOf(state);
	const misses = lump.from - 1;
	const name = line(chanceOf(variable, lump.relation, lump.from), EQUALS, chanceOf(variable, '>', misses), PAUSE);
	return line(target, allMissed(name, p, misses));
}

/** The misses before the 16-or-more column, counted from the tries already missed: 15 − r. */
const missesBeforeLump = (state: CountState): number => lumpOf(state).lump.from - 1 - state.missed;

/**
 * "; the 16-or-more column, which gathers every later try, is taller" when that column, which holds every later try at
 * once, outgrows the tallest single bar (Rare's (7/8)¹⁵ ≈ 0.1349 against 1/8), else nothing. Compared exactly.
 */
function tallerLump(state: CountState, tallest: ChanceValue): string {
	const lump = geometricTail(parameterOf(state), missesBeforeLump(state));
	if (lump.kind !== 'exact' || tallest.kind !== 'exact') throw new Error('geometricCopy: a geometric chance is always exact');
	if (bigCompare(bigFraction(lump.value), bigFraction(tallest.value)) <= 0) return '';
	return `; ${lumpColumn(state)}, which gathers every later ${unitOf(state).one}, is taller`;
}

const meanFromStart = (state: CountState): SpokenLine => line('Mean: ', MU, EQUALS, { visible: '1/p', spoken: '1 over p' }, EQUALS, amountOf(state, countModelOf(state).mean), '.');

function tallestFromStart(state: CountState): SpokenLine {
	const { variable } = countSetupOf(state).axis;
	const unit = unitOf(state);
	const [value] = countModelOf(state).tallest;
	const chance = barAt(state, value);
	return line(`Tallest bar: ${unit.one} ${value}, `, withValue(chanceOf(variable, '=', value), chanceClause(chance)), tallerLump(state, chance), '.');
}

// ---- first-six ----

/** "More than 3 rolls: P(T > 3) = (5/6)³ = 125/216 ≈ 0.5787." */
function longerWait(state: CountState): SpokenLine {
	const { axis } = countSetupOf(state);
	const chance = allMissed(chanceOf(axis.variable, '>', state.tail), parameterOf(state), state.tail);
	return line(`More than ${countOf(state, state.tail)}: `, chance, state.tail === axis.last ? `, ${lumpColumn(state)}.` : '.');
}

/** True at any read position, so the verdict stands while the reader moves on. */
function firstSixFacts(state: CountState): SpokenLine {
	const { variable } = countSetupOf(state).axis;
	const first = withValue(chanceOf(variable, '=', 1), chanceClause(barAt(state, 1)));
	return line('Every bar is ', miss(parameterOf(state)), ' of the one before it, so the first bar is the tallest: ', first, '.');
}

export const firstSixCopy: CountCopy = {
	boardLabel: (state) =>
		state.checked
			? `Rolls until the first six on a fair die, with ${lumpColumn(state)} hatched. Read a bar with Read the bar for, and a longer wait with More than.`
			: `Rolls until the first six on a fair die. Set Your guess for the most likely roll, then press Check; the chart, with ${itsLumpColumn(state)} hatched, appears after.`,
	status: ({ checked }) => line('A fair die, rolled until the first six. T counts the rolls.', checked ? '' : ' Pick the most likely roll, then press Check.'),
	axisCaption: () => 'Rolls until the first six',
	cover: { panel: () => 'The chart appears once you lock in your guess.', moved: null },
	readTarget: tryTarget,
	readButtons: tryButtons,
	mean: meanFromStart,
	spread: () => null,
	tallest: tallestFromStart,
	read: (state) => line(readFromStart(state), '.'),
	tail: {
		output: (state) => `More than ${countOf(state, state.tail)}.`,
		buttons: (state) => ({ fewer: `Fewer ${unitOf(state).many}`, more: `More ${unitOf(state).many}` }),
		first: (state) => `More than 0 ${unitOf(state).many} is the shortest wait.`,
		last: (state) => `More than ${countSetupOf(state).axis.last} ${unitOf(state).many} is the last one shown; ${lumpColumn(state)} holds the rest.`,
	},
	closing: longerWait,
	verdict: (state) =>
		verdictWith(
			state,
			{
				'roll-3': 'roll 3 is less likely than roll 1, because the first six has to wait for two misses first.',
				'roll-6': 'roll 6 is the average wait, not the most likely one.',
			},
			firstSixFacts(state),
		),
	verdictScope: null,
	table: (state) => ({ caption: line('Chances of the first six on each roll'), headers: ['Roll', 'Chance'], rows: chanceRows(state) }),
	tableBody: (state) => line(`It lists ${unitOf(state).many} ${valueSpan(state)} and ${lumpColumn(state)}; together they add up to 1. `, ROUNDED_TABLE_SENTENCE),
};

// ---- geometric-memory ----

/** The try at the dial's position: a die, a coin, or a rare success, with its words (setup data, by position). */
function experimentOf(state: CountState): Trial {
	const found = countSetupOf(state).dial.trials?.[state.dial];
	if (!found) throw new Error(`geometricCopy: setup "${state.setupId}" names no try at dial position ${state.dial}`);
	return found;
}

const LOCK_IN = 'Lock in your guess to see the chances given the misses.';

/** "the first 5 rolls were misses", "the first roll was a miss". */
function missesWere(state: CountState): string {
	const { one, many } = unitOf(state);
	return state.missed === 1 ? `the first ${one} was a miss` : `the first ${state.missed} ${many} were misses`;
}

/** "given no six in the first 5 rolls", "given no six in the first roll". */
function givenNone(state: CountState): string {
	const { one, many } = unitOf(state);
	const first = state.missed === 1 ? one : `${state.missed} ${many}`;
	return `given no ${experimentOf(state).success} in the first ${first}`;
}

/** The chances given the misses show once Check has passed and there are misses to be given. */
const givenShown = (state: CountState): boolean => state.checked && state.missed > 0;

/** "P(T = 8 | T > 5) = (5/6)² × 1/6 = 25/216 ≈ 0.1157, the same as P(T = 3)": the chance from the start, r tries on. */
function givenChance(state: CountState, k: number): SpokenLine {
	const { variable } = countSetupOf(state).axis;
	const p = parameterOf(state);
	const r = state.missed;
	const name = line(chanceOf(variable, '=', k, r), PAUSE);
	return line(successOn(name, p, k - r, barAt(state, k - r)), ', the same as ', chanceOf(variable, '=', k - r));
}

function memoryRead(state: CountState): SpokenLine {
	const { variable } = countSetupOf(state).axis;
	const target = capitalize(tryTarget(state));
	if (!readsLump(state) && state.read <= state.missed) return line(`${target} can't happen now: ${missesWere(state)}.`);
	if (!givenShown(state)) return line(readFromStart(state), state.missed > 0 && !state.checked ? ', counted from the start.' : '.');
	if (!readsLump(state)) return line(`${target}, ${givenNone(state)}: `, givenChance(state, state.read), '.');
	const { lump } = lumpOf(state);
	const misses = missesBeforeLump(state);
	const name = line(chanceOf(variable, lump.relation, lump.from, state.missed), PAUSE);
	return line(`${target}, ${givenNone(state)}: `, allMissed(name, parameterOf(state), misses), ', the same as ', chanceOf(variable, '>', misses), '.');
}

function memoryStatus(state: CountState): SpokenLine {
	const facts = line(experimentOf(state).experiment, ': p', EQUALS, hit(parameterOf(state)), `. T counts the ${unitOf(state).many}.`);
	const misses = state.missed > 0 ? ` ${capitalize(missesWere(state))}.` : '';
	if (state.checked) return line(facts, misses);
	return line(facts, misses, state.missed > 0 ? ' The bars still show the chances from the start.' : '', ` ${LOCK_IN}`);
}

function memoryMean(state: CountState): SpokenLine | null {
	if (state.missed === 0) return meanFromStart(state);
	if (!givenShown(state)) return null;
	const r = fraction(state.missed, 1);
	const { mean } = countModelOf(state);
	const sum = addFractions(r, mean);
	return line(`Given ${state.missed} missed, the mean wait is `, amountLine(r), PLUS, amountLine(mean), EQUALS, amountOf(state, sum), '.');
}

/** "(5/6)" / "5 over 6": a fraction grouped where it divides or is divided. */
const grouped = (part: SpokenLine): SpokenLine => ({ visible: `(${part.visible})`, spoken: part.spoken });

/** Asked for only with no misses: after them the marks are hidden and countDescribe says why. */
function memorySpread(state: CountState): SpokenLine {
	const p = parameterOf(state);
	const { variance } = countModelOf(state);
	const rule: SpokenLine = { visible: '(1 − p)/p²', spoken: '1 minus p, over p squared' };
	const worked = line(grouped(miss(p)), { visible: '/', spoken: ', divided by ' }, grouped(ratioLine(p.numerator, p.denominator ** 2)));
	return line('Variance: ', rule, PAUSE, EQUALS, worked, PAUSE, EQUALS, amountLine(variance), '. ', deviationSentence(state, variance));
}

function memoryTallest(state: CountState): SpokenLine | null {
	if (!state.checked) return null;
	if (state.missed === 0) return tallestFromStart(state);
	const { variable } = countSetupOf(state).axis;
	const k = state.missed + 1;
	const chance = barAt(state, 1);
	return line(`Tallest bar: ${unitOf(state).one} ${k}, `, withValue(line(chanceOf(variable, '=', k, state.missed), PAUSE), chanceClause(chance)), tallerLump(state, chance), '.');
}

/** "More than 5 more rolls, given 5 missed: P(T > 10 | T > 5) = (5/6)⁵ …, the same as P(T > 5) from the start." */
function memoryLine(state: CountState): SpokenLine | null {
	if (!givenShown(state)) return null;
	const { variable } = countSetupOf(state).axis;
	const r = state.missed;
	const { one, many } = unitOf(state);
	const name = line(chanceOf(variable, '>', 2 * r, r), PAUSE);
	return line(`More than ${r} more ${r === 1 ? one : many}, given ${r} missed: `, allMissed(name, parameterOf(state), r), ', the same as ', chanceOf(variable, '>', r), ' from the start.');
}

/** The chance of each column given the misses: "can't happen" up to r, then the start moved r places, the lump grown. */
function givenCells(state: CountState): TableCell[] {
	const { axis } = countSetupOf(state);
	const values = Array.from({ length: axis.last - axis.first + 1 }, (_, index) => axis.first + index);
	const cells = values.map((k) => (k <= state.missed ? line("can't happen") : chanceTableCell(barAt(state, k - state.missed))));
	return [...cells, chanceTableCell(geometricTail(parameterOf(state), missesBeforeLump(state)))];
}

function memoryTable(state: CountState): { caption: SpokenLine; headers: readonly TableCell[]; rows: readonly (readonly TableCell[])[] } {
	const { success } = experimentOf(state);
	const unit = unitOf(state);
	const caption = line(`Chances of the first ${success} on each ${unit.one}, p`, EQUALS, hit(parameterOf(state)));
	const headers: TableCell[] = [capitalize(unit.one), 'From the start'];
	const rows = chanceRows(state);
	if (!givenShown(state)) return { caption, headers, rows };
	const given = givenCells(state);
	return { caption, headers: [...headers, `Given ${state.missed} missed`], rows: rows.map((row, index) => [...row, given[index]]) };
}

/** Built from the state Check leads to, so it stands while the reader moves on. */
function memoryVerdict(state: CountState): SpokenLine {
	const finest = { ...state, ...countSetupOf(state).gate?.onCheck };
	const facts = line(capitalize(givenNone(finest)), ', ', givenChance(finest, finest.read), ': the die doesn\'t remember the misses.');
	return verdictWith(state, { more: 'the misses don\'t make a six due.', less: 'the bar at roll 6 is short only because most waits end before it.' }, facts);
}

/** What a preset other than the die does, given its p: it forgets its misses too (decision 0027 item 19). */
const VERDICT_SCOPES: Readonly<Partial<Record<string, (p: Fraction) => SpokenLine>>> = {
	coin: (p) => line("On Coin the coin doesn't remember its misses either: after any misses, the next flip is a head with chance ", hit(p), '.'),
	rare: (p) => line("On Rare the tries don't remember their misses either: after any misses, the next try succeeds with chance ", hit(p), '.'),
};

/**
 * Under the verdict, on a preset the guess wasn't about: "That verdict is for the die, as on Die, p = 1/6. On Coin …".
 * Null on the preset Check set, so the die's answer doesn't read as being about a coin's flips.
 */
function memoryVerdictScope(state: CountState): SpokenLine | null {
	const { gate, presets } = countSetupOf(state);
	const asked = presets.find((preset) => preset.dial === gate?.onCheck.dial);
	if (!asked) throw new Error(`CountBoard: setup "${state.setupId}" has no preset at the dial its Check sets`);
	const now = activePreset(state);
	if (!now || now.id === asked.id) return null;
	const instead = VERDICT_SCOPES[now.id];
	if (!instead) throw new Error(`CountBoard: setup "${state.setupId}" says nothing under its verdict on the preset "${now.id}"`);
	return line('That verdict is for the die, as on ', asked.label, '. ', instead(parameterOf(state)));
}

export const geometricMemoryCopy: CountCopy = {
	boardLabel: (state) =>
		state.checked
			? `Waiting for the first success, with ${lumpColumn(state)} hatched. Switch Coin, Die and Rare with the presets, set Tries already missed, and read a bar with Read the bar for. After misses, the bars show the chances given the misses, with the starting chart as a dashed outline.`
			: `Rolls until the first six on a fair die, with the chances from the start and ${lumpColumn(state)} hatched. Set Tries already missed to turn the rolls that missed into dotted outlines; the other bars keep their chances from the start. Set Your guess, then press Check to see the chances given the misses.`,
	status: memoryStatus,
	axisCaption: (state) => `${capitalize(unitOf(state).many)} until the first ${experimentOf(state).success}`,
	cover: null,
	readTarget: tryTarget,
	readButtons: tryButtons,
	mean: memoryMean,
	spread: memorySpread,
	tallest: memoryTallest,
	read: memoryRead,
	tail: null,
	closing: memoryLine,
	verdict: memoryVerdict,
	verdictScope: memoryVerdictScope,
	table: memoryTable,
	tableBody: (state) =>
		line(`It lists ${unitOf(state).many} ${valueSpan(state)} and ${lumpColumn(state)} from the start`, givenShown(state) ? `, and given ${state.missed} missed` : '', '; each column adds up to 1. ', ROUNDED_TABLE_SENTENCE),
};
