// How each cdf-stairs preset is worded (decision 0035): coins count heads with bare fractions, and First six counts rolls
// with powers of 5/6. stairsCopy.ts builds every sentence from these, so rolls and heads can't mix when a preset changes.
// Every number goes through chanceNumbers.ts.
import { fraction, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { chanceClause, exactChance, MAX_SHOWN_DENOMINATOR, powerLine, ratioLine } from '../distributionBoard/chanceNumbers.ts';
import { byFormula, chanceOf, line, MINUS, PAUSE, TIMES, withValue, type LinePart } from '../distributionBoard/spokenParts.ts';
import type { SupportAxis } from '../distributionBoard/supportAxis.ts';
import { bareFraction } from './curveAxis.ts';
import type { StairsPreset } from './curveSetups.ts';
import type { StairsBar } from './stairsModel.ts';

/** A step's two levels inside a sentence, and the breath a power needs before the words after it. */
export interface StepLevels {
	before: SpokenLine;
	after: SpokenLine;
	pause: LinePart;
}

export interface StairsWords {
	/** Opens the status line: "Four fair coins are flipped." */
	experiment: string;
	/** Opens the table's caption: "Four fair coins". */
	caption: string;
	/** Names the preset the guess was about: "four coins"; null on a preset it never is. */
	asked: string | null;
	/** Opens the bars' label. */
	bars: string;
	/** Closes the stairs' label where they hold more than steps, or empty. */
	stairsNote: string;
	axisTitle: string;
	/** The first column of the table: "Heads", "Roll". */
	header: string;
	/** What the table lists, and how its running total ends. */
	listed: string;
	ending: string;
	/** A value where something happens: "2 heads", "roll 2". */
	valueName: (value: number) => string;
	/** "the bars for 2 and 3 heads", "the bars for rolls 2 and 3". */
	twoBars: (before: number, after: number) => string;
	/** "P(X = 2) = 3/8 = 0.375", "P(T = 4) = (5/6)³ × 1/6 = 125/1296 ≈ 0.0965". */
	chance: (bar: StairsBar) => SpokenLine;
	/** The running total named, and its value up to `bar`: "F(4) = 1 − (5/6)⁴ = 671/1296 ≈ 0.5177". */
	total: (name: SpokenLine, bar: StairsBar | null) => SpokenLine;
	levels: (before: StairsBar | null, after: StairsBar) => StepLevels;
	/** Why the scope line's preset gives the verdict's answer too: "no value lies between 2 and 2.5 either". */
	alsoFlat: (before: number, at: SpokenLine) => SpokenLine;
	/** "P(T ≥ 16) = (5/6)¹⁵ ≈ 0.0649", the chance past the last bar; null where every value has a bar. */
	rest: SpokenLine | null;
}

const NOTHING_YET = fraction(0, 1);
const clause = (value: Fraction): SpokenLine => chanceClause(exactChance(value));
const totalOf = (bar: StairsBar | null): Fraction => bar?.total ?? NOTHING_YET;

function coinWords(coins: string, asked: string | null, preset: StairsPreset, { variable, unit }: SupportAxis): StairsWords {
	const { bars } = preset.model;
	return {
		experiment: `${coins} are flipped.`,
		caption: coins,
		asked,
		bars: `${coins}, drawn as bars, one for each number of ${unit.many}.`,
		stairsNote: '',
		axisTitle: `Number of ${unit.many}`,
		header: 'Heads',
		listed: `${bars[0].value} to ${bars[bars.length - 1].value} ${unit.many}`,
		ending: 'the last running total is 1',
		valueName: (value) => `${value} ${value === 1 ? unit.one : unit.many}`,
		twoBars: (before, after) => `the bars for ${before} and ${after} ${unit.many}`,
		chance: ({ value, chance }) => withValue(chanceOf(variable, '=', value), clause(chance)),
		total: (name, bar) => withValue(name, clause(totalOf(bar))),
		levels: (before, after) => ({ before: bareFraction(totalOf(before)), after: bareFraction(after.total), pause: '' }),
		alsoFlat: (before, at) => line(`no value lies between ${before} and `, at, ' either'),
		rest: null,
	};
}

/** A die's chance of a six, and of a miss. */
const SIX = ratioLine(1, 6);
const MISS = ratioLine(5, 6);
/** "(5/6)³", and "5/6" for one miss. */
const missed = (rolls: number): SpokenLine => (rolls === 1 ? MISS : powerLine(MISS, rolls));
/** "1 − (5/6)⁴": the chance that the first so many rolls are not all misses. */
const notAllMissed = (rolls: number): SpokenLine => line('1', MINUS, missed(rolls));

function rollTotal(name: SpokenLine, bar: StairsBar | null): SpokenLine {
	// After one roll the chance is 1/6 itself, so there is no power to write.
	if (!bar || bar.value === 1) return withValue(name, clause(totalOf(bar)));
	return byFormula(name, notAllMissed(bar.value), clause(bar.total));
}

/** Two bare fractions, or two powers as soon as one fraction is too long to read, so a step never mixes the forms. */
function rollLevels(before: StairsBar | null, after: StairsBar): StepLevels {
	if (!before || after.total.denominator <= MAX_SHOWN_DENOMINATOR) return { before: bareFraction(totalOf(before)), after: bareFraction(after.total), pause: '' };
	return { before: notAllMissed(before.value), after: notAllMissed(after.value), pause: PAUSE };
}

/** "the 16-or-more column". */
export function lumpColumn({ lump }: SupportAxis): string {
	if (!lump) throw new Error('stairsWords.lumpColumn: this axis has no lump to name');
	return `the ${lump.words.replaceAll(' ', '-')} column`;
}

function firstSixWords(preset: StairsPreset, support: SupportAxis): StairsWords {
	const { variable, unit, first, last, lump } = support;
	const { lump: rest } = preset.model;
	if (!lump || !rest) throw new Error(`stairsWords: preset "${preset.id}" needs a lump for the rolls past ${last}`);
	return {
		experiment: 'A fair die is rolled until the first six.',
		caption: 'Rolls until the first six',
		asked: null,
		bars: `Rolls until the first six on a fair die, drawn as bars, one for each number of ${unit.many} from ${first} to ${last}, with ${lumpColumn(support)} hatched.`,
		stairsNote: ` The hatched block at the top is ${lumpColumn(support)}.`,
		axisTitle: 'Rolls until the first six',
		header: 'Roll',
		listed: `${unit.many} ${first} to ${last} and ${lumpColumn(support)}`,
		ending: `with ${lumpColumn(support)} the total is 1`,
		valueName: (value) => `${unit.one} ${value}`,
		twoBars: (before, after) => `the bars for ${unit.many} ${before} and ${after}`,
		chance: ({ value, chance }) => {
			const name = chanceOf(variable, '=', value);
			return value === 1 ? withValue(name, clause(chance)) : byFormula(name, line(missed(value - 1), TIMES, SIX), clause(chance));
		},
		total: rollTotal,
		levels: rollLevels,
		alsoFlat: () => line(`the running total is flat between ${unit.many} too`),
		rest: byFormula(chanceOf(variable, lump.relation, lump.from), missed(last), clause(rest)),
	};
}

const WORDS: Readonly<Record<string, (preset: StairsPreset, support: SupportAxis) => StairsWords>> = {
	'coins-4': (preset, support) => coinWords('Four fair coins', 'four coins', preset, support),
	'coins-10': (preset, support) => coinWords('Ten fair coins', null, preset, support),
	'first-six': firstSixWords,
};

export function wordsFor(preset: StairsPreset, support: SupportAxis): StairsWords {
	const words = WORDS[preset.id];
	if (!words) throw new Error(`stairsWords: preset "${preset.id}" has no experiment to name`);
	return words(preset, support);
}
