// What `poisson-rate` says (decision 0027): star counts with an average count λ the reader sets. The Poisson formula and
// the tallest-bars sentence also serve `stars-slices`, which sets the Poisson chances beside its own.
import type { Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { amountLine, chanceClause, chanceLine, expLine, factorialLine, powerLine, ROUNDED_TABLE_SENTENCE, type ChanceValue } from './chanceNumbers.ts';
import { amountOf, barAt, chanceRows, countOf, deviationSentence, lumpOf, lumpWords, type CountCopy } from './countCopy.ts';
import { activePreset, countModelOf, countSetupOf, parameterOf, readsLump, unitOf, type CountState } from './countState.ts';
import { chanceOf, EQUALS, LAMBDA, line, MU, OVER, TIMES, withValue } from './spokenParts.ts';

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

/** "e^(−3) × 3³/3!"; at 0 the factors after e are 1, so only "e^(−3)" is written. */
export function poissonFormula(rate: Fraction, k: number): SpokenLine {
	return k === 0 ? expLine(rate) : line(expLine(rate), TIMES, powerLine(rate, k), OVER, factorialLine(k));
}

/** What the read pair points at on a star count: "3 stars", or "16 or more stars". */
export const starTarget = (state: CountState): string => (readsLump(state) ? lumpWords(state) : countOf(state, state.read));

function read(state: CountState): SpokenLine {
	const { variable } = countSetupOf(state).axis;
	if (readsLump(state)) {
		const { lump, chance } = lumpOf(state);
		return line(starTarget(state), ': ', withValue(chanceOf(variable, lump.relation, lump.from), chanceClause(chance)), '.');
	}
	const formula = line(chanceOf(variable, '=', state.read), EQUALS, poissonFormula(parameterOf(state), state.read));
	return line(starTarget(state), ': ', withValue(formula, chanceClause(barAt(state, state.read))), '.');
}

/** "2 and 3 stars, each P ≈ 0.2240" / "… each with a chance of about 0.2240". */
export function tiedBars(values: readonly number[], unit: string, chance: ChanceValue): SpokenLine {
	const each: SpokenLine = { visible: `each P ${chanceClause(chance).visible}`, spoken: `each with a chance of ${chanceLine(chance).spoken}` };
	return line(`${values[0]} and ${values[1]} ${unit}, `, each);
}

function tallest(state: CountState): SpokenLine {
	const { variable } = countSetupOf(state).axis;
	const unit = unitOf(state);
	const values = countModelOf(state).tallest;
	const chance = barAt(state, values[0]);
	if (values.length > 1) return line('Tallest bars: ', tiedBars(values, unit.many, chance), '.');
	return line(`Tallest bar: ${countOf(state, values[0])}, `, withValue(chanceOf(variable, '=', values[0]), chanceClause(chance)), '.');
}

export const poissonRateCopy: CountCopy = {
	boardLabel: () =>
		'Star counts with an average count lambda you set, with the mean marked and the 16-or-more column hatched. Set it with the Average count lambda slider, turn on the spread, and switch presets to compare how far the count spreads.',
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
	table: (state) => ({ caption: line('Chances of each star count, ', lambdaEquals(state)), headers: ['Stars', 'Chance'], rows: chanceRows(state) }),
	tableBody: () => line('It lists the chances of 0 to 15 stars and of 16 or more; together they add up to 1. ', ROUNDED_TABLE_SENTENCE),
};
