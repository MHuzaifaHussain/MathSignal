// What `stars-slices` says (decision 0027): an hour cut into slices that each hold at most one star, with chance 3/n, so the
// star count is binomial and closes in on the Poisson as the slices get finer. The Poisson half of every line, the gap and
// the tallest bars wait for Check, because they answer the guess.
import { fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { amountLine, chanceClause, chanceLine, chanceTableCell, countChanceLine, expLine, floatChance, LE_CAM_BOUND_LINE, positionText, powerLine, ratioLine, ROUNDED_TABLE_SENTENCE, sizeLine } from './chanceNumbers.ts';
import { barAt, chanceRows, coverFrom, lumpColumn, lumpFrom, lumpOf, poissonFormula, starTarget, tallestSentence, valueSpan, verdictWith, type CountCopy } from './countCopy.ts';
import { SLICES_RATE, slicesGap } from './countFamilies.ts';
import { chanceNumber, sliceLength } from './countSetups.ts';
import { chartCovered, countModelOf, countSetupOf, overlayOf, parameterOf, readsLump, type CountState } from './countState.ts';
import { byFormula, chanceOf, EQUALS, line, MINUS, withValue } from './spokenParts.ts';

const COVERED_SENTENCE = 'The chart is covered until you lock in your guess.';
/** Two distributions can differ by 2 at most, so a larger bound is no bound. */
const LARGEST_GAP = 2;

const slicesOf = (state: CountState): number => parameterOf(state).numerator;
/** "3,600 slices". */
const slicesWords = (state: CountState): string => `${positionText(parameterOf(state))} slices`;

function status(state: CountState): SpokenLine {
	const { every } = sliceLength(slicesOf(state));
	const facts = line(`${slicesWords(state)}, one every ${every}, each with chance `, countChanceLine(SLICES_RATE, slicesOf(state)), ' of a star.');
	if (state.checked) return facts;
	return line(facts, ' ', chartCovered(state) ? COVERED_SENTENCE : 'Slide to more slices, pick a guess, then press Check.');
}

/** "P(X = 0) = (1 − 3/60)⁶⁰ ≈ 0.0461": the same form at every slice count, because it is what settles. */
function noStars(state: CountState): SpokenLine {
	const slices = slicesOf(state);
	const everySliceEmpty = powerLine(line('1', MINUS, ratioLine(SLICES_RATE, slices)), slices);
	return byFormula(chanceOf(countSetupOf(state).axis.variable, '=', 0), everySliceEmpty, chanceClause(barAt(state, 0)));
}

/** The name of the chance the read pair points at: "P(X = 3)", "P(X ≥ 12)". */
function readName(state: CountState): SpokenLine {
	const { variable } = countSetupOf(state).axis;
	const { lump } = lumpOf(state);
	return readsLump(state) ? chanceOf(variable, lump.relation, lump.from) : chanceOf(variable, '=', state.read);
}

function binomialHalf(state: CountState): SpokenLine {
	if (state.read === 0) return noStars(state);
	const chance = readsLump(state) ? lumpOf(state).chance : barAt(state, state.read);
	const value = withValue(readName(state), chanceClause(chance));
	return chanceNumber(chance) === 0 ? line(`can't happen with ${slicesWords(state)}, `, value) : value;
}

function poissonHalf(state: CountState): SpokenLine {
	const { rate, chances } = overlayOf(state);
	const expression = readsLump(state) ? readName(state) : poissonFormula(rate, state.read);
	return line(' Poisson: ', withValue(expression, chanceClause(chances[state.read])), '.');
}

function tallest(state: CountState): SpokenLine | null {
	if (!state.checked) return null;
	const { chances, tallest: poissonTallest } = overlayOf(state);
	const own = tallestSentence(state, 'Tallest', countModelOf(state).tallest, (value) => barAt(state, value));
	return line(own, ' ', tallestSentence(state, "The Poisson's tallest", poissonTallest, (value) => chances[value]));
}

/** How far the slices still are from the Poisson, over every count, and the most Le Cam's bound 2np² lets it be. */
function gap(state: CountState): SpokenLine | null {
	if (!state.checked) return null;
	const slices = slicesOf(state);
	const numerator = 2 * SLICES_RATE ** 2;
	const bound = line(LE_CAM_BOUND_LINE, EQUALS, ratioLine(numerator, slices), EQUALS, amountLine(fraction(numerator, slices)));
	const empty = numerator / slices > LARGEST_GAP ? `, more than the largest possible gap of ${LARGEST_GAP}, so it says nothing here` : '';
	return line('Total gap from the Poisson: ', sizeLine(floatChance(slicesGap(slices))), '. Le Cam\'s bound: ', bound, `${empty}.`);
}

/** Built from the state Check leads to, so it stands while the reader moves on. */
function verdict(state: CountState): SpokenLine {
	const { dial, gate } = countSetupOf(state);
	if (!gate) throw new Error(`CountBoard: setup "${state.setupId}" has no guess to answer`);
	const finest = { ...state, ...gate.onCheck };
	const coarsest = { ...state, dial: dial.opening };
	const { rate, chances } = overlayOf(state);
	return verdictWith(
		state,
		{
			falls: 'finer slices make a starless hour more likely, not less.',
			same: line('it rises from ', chanceLine(barAt(coarsest, 0)), ` at ${slicesWords(coarsest)}.`),
		},
		line(`With ${positionText(parameterOf(finest))} ${sliceLength(slicesOf(finest)).named} slices, `, noStars(finest), ', and it settles at ', withValue(expLine(rate), chanceClause(chances[0])), ', about 1 hour in 20.'),
	);
}

export const starsSlicesCopy: CountCopy = {
	boardLabel: (state) =>
		state.checked
			? `Stars in one hour, counted in slices that each hold at most one star, with ${lumpColumn(state)} hatched and the Poisson chances as a dashed outline. Choose the slices with the Slices in the hour slider and read a bar with Read the bar for.`
			: `Stars in one hour, counted in slices that each hold at most one star, with ${lumpColumn(state)} hatched. Choose the slices with the Slices in the hour slider and read a bar with Read the bar for. From ${coverFrom(state)} slices on, lock in your guess first.`,
	status,
	axisCaption: () => 'Number of stars',
	cover: {
		panel: (state) => `The chart for ${coverFrom(state)} or more slices appears once you lock in your guess.`,
		moved: (state) => `${slicesWords(state)}. ${COVERED_SENTENCE}`,
	},
	readTarget: starTarget,
	readButtons: () => ({ fewer: 'Fewer stars', more: 'More stars' }),
	mean: () => null,
	spread: () => null,
	tallest,
	read: (state) => line(starTarget(state), ': ', binomialHalf(state), '.', state.checked ? poissonHalf(state) : ''),
	tail: null,
	closing: gap,
	verdict,
	// The verdict is about the slices growing finer, which no preset changes.
	verdictScope: null,
	table: (state) => {
		const caption = line(`Chances of each star count with ${slicesWords(state)}`);
		const rows = chanceRows(state);
		if (!state.checked) return { caption, headers: ['Stars', 'Binomial'], rows };
		const { chances } = overlayOf(state);
		return { caption, headers: ['Stars', 'Binomial', 'Poisson'], rows: rows.map((row, index) => [...row, chanceTableCell(chances[index])]) };
	},
	tableBody: (state) => line(`It lists the chances of ${valueSpan(state)} stars and of ${lumpFrom(state)}; each column adds up to 1. `, ROUNDED_TABLE_SENTENCE),
};
