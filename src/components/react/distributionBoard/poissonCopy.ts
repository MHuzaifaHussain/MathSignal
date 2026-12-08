// What `poisson-rate` says (decision 0027): star counts with an average count λ the reader sets. The Poisson formula,
// the star words and the tallest-bars sentence, which `stars-slices` also uses, are in countCopy.ts.
import type { SpokenLine } from '../guided/spokenLine.ts';
import { amountLine, chanceClause, ROUNDED_TABLE_SENTENCE } from './chanceNumbers.ts';
import { amountOf, barAt, chanceRows, deviationSentence, lumpColumn, lumpFrom, lumpOf, poissonFormula, starTarget, tallestSentence, valueSpan, type CountCopy } from './countCopy.ts';
import { activePreset, countModelOf, countSetupOf, parameterOf, readsLump, type CountState } from './countState.ts';
import { chanceOf, EQUALS, LAMBDA, line, MU, withValue } from './spokenParts.ts';

/** What each preset counts: stars at an hourly rate, over a window. */
const PRESET_WINDOWS: Readonly<Record<string, { hourly: number; window: string }>> = {
	'two-an-hour': { hourly: 2, window: 'one hour' },
	'shooting-stars': { hourly: 3, window: 'one hour' },
	'two-hours': { hourly: 3, window: 'two hours' },
	'eight-an-hour': { hourly: 8, window: 'one hour' },
};

const lambdaEquals = (state: CountState): SpokenLine => line(LAMBDA, EQUALS, amountLine(parameterOf(state)));

function status(state: CountState): SpokenLine {
	const preset = activePreset(state);
	if (!preset) return line(lambdaEquals(state), ': on average ', amountOf(state, parameterOf(state)), ' in the count.');
	const { hourly, window } = PRESET_WINDOWS[preset.id];
	return line(`Stars at ${hourly} an hour on average, counted for ${window}: `, lambdaEquals(state), '.');
}

function read(state: CountState): SpokenLine {
	const { variable } = countSetupOf(state).axis;
	if (readsLump(state)) {
		const { lump, chance } = lumpOf(state);
		return line(starTarget(state), ': ', withValue(chanceOf(variable, lump.relation, lump.from), chanceClause(chance)), '.');
	}
	const formula = line(chanceOf(variable, '=', state.read), EQUALS, poissonFormula(parameterOf(state), state.read));
	return line(starTarget(state), ': ', withValue(formula, chanceClause(barAt(state, state.read))), '.');
}

/** "Tallest bars: 2 and 3 stars, each P ≈ 0.2240." */
const tallest = (state: CountState): SpokenLine => tallestSentence(state, 'Tallest', countModelOf(state).tallest, (value) => barAt(state, value));

export const poissonRateCopy: CountCopy = {
	boardLabel: (state) =>
		`Star counts with an average count lambda you set, with the mean marked and ${lumpColumn(state)} hatched. Set it with the Average count lambda slider, turn on the spread, and switch presets to compare how far the count spreads.`,
	status,
	axisCaption: () => 'Number of stars',
	cover: null,
	readTarget: starTarget,
	readButtons: () => ({ fewer: 'Fewer stars', more: 'More stars' }),
	mean: (state) => line('Mean: ', MU, EQUALS, LAMBDA, EQUALS, amountOf(state, countModelOf(state).mean), '.'),
	spread: (state) => {
		const { variance } = countModelOf(state);
		return line('Variance: ', LAMBDA, EQUALS, amountLine(variance), '. ', deviationSentence(state, variance));
	},
	tallest,
	read,
	tail: null,
	closing: () => null,
	verdict: null,
	verdictScope: null,
	table: (state) => ({ caption: line('Chances of each star count, ', lambdaEquals(state)), headers: ['Stars', 'Chance'], rows: chanceRows(state) }),
	tableBody: (state) => line(`It lists the chances of ${valueSpan(state)} stars and of ${lumpFrom(state)}; together they add up to 1. `, ROUNDED_TABLE_SENTENCE),
};
