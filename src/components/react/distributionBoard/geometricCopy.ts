// What the geometric boards say (decision 0027): T counts the tries up to and including the first success, and p = 1/m.
// `first-six` rolls a fair die and asks which roll is the most likely.
import type { Fraction } from '../boardMath.ts';
import { capitalize } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { chanceClause, powerLine, ratioLine, ROUNDED_TABLE_SENTENCE, type ChanceValue } from './chanceNumbers.ts';
import { amountOf, barAt, chanceRows, countOf, lumpColumn, lumpOf, lumpWords, verdictWith, type CountCopy } from './countCopy.ts';
import { geometricTail } from './countFamilies.ts';
import { countModelOf, countSetupOf, parameterOf, readsLump, type CountState } from './countState.ts';
import { byFormula, chanceOf, EQUALS, line, MU, PAUSE, TIMES, withValue } from './spokenParts.ts';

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
const tryTarget = (state: CountState): string => (readsLump(state) ? lumpWords(state) : `${countSetupOf(state).axis.unit.one} ${state.read}`);

function tryButtons(state: CountState): { fewer: string; more: string } {
	const { one } = countSetupOf(state).axis.unit;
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

const meanFromStart = (state: CountState): SpokenLine => line('Mean: ', MU, EQUALS, { visible: '1/p', spoken: '1 over p' }, EQUALS, amountOf(state, countModelOf(state).mean), '.');

function tallestFromStart(state: CountState): SpokenLine {
	const { variable, unit } = countSetupOf(state).axis;
	const [value] = countModelOf(state).tallest;
	return line(`Tallest bar: ${unit.one} ${value}, `, withValue(chanceOf(variable, '=', value), chanceClause(barAt(state, value))), '.');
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
	boardLabel: ({ checked }) =>
		checked
			? 'Rolls until the first six on a fair die, with the 16-or-more column hatched. Read a bar with Read the bar for, and a longer wait with More than.'
			: 'Rolls until the first six on a fair die. Set Your guess for the most likely roll, then press Check; the chart, with its 16-or-more column hatched, appears after.',
	status: ({ checked }) => line('A fair die, rolled until the first six. T counts the rolls.', checked ? '' : ' Pick the most likely roll, then press Check.'),
	axisCaption: () => 'Rolls until the first six',
	cover: { panel: 'The chart appears once you lock in your guess.', moved: null },
	readTarget: tryTarget,
	readButtons: tryButtons,
	mean: meanFromStart,
	spread: () => null,
	tallest: tallestFromStart,
	read: (state) => line(readFromStart(state), '.'),
	tail: {
		output: (state) => `More than ${countOf(state, state.tail)}.`,
		buttons: (state) => ({ fewer: `Fewer ${countSetupOf(state).axis.unit.many}`, more: `More ${countSetupOf(state).axis.unit.many}` }),
		first: (state) => `More than 0 ${countSetupOf(state).axis.unit.many} is the shortest wait.`,
		last: (state) => `More than ${countSetupOf(state).axis.last} ${countSetupOf(state).axis.unit.many} is the last one shown; ${lumpColumn(state)} holds the rest.`,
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
	table: (state) => ({ caption: line('Chances of the first six on each roll'), headers: ['Roll', 'Chance'], rows: chanceRows(state) }),
	tableBody: () => line('It lists rolls 1 to 15 and the 16-or-more column; together they add up to 1. ', ROUNDED_TABLE_SENTENCE),
};
