// The count-mode setups (decision 0027): distributions of a count with no upper end, on a fixed axis whose last column
// gathers "K or more" and on a fixed scale. Every setup is validated over every position of its dial before it renders.
import { compareFractions, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import { plural } from '../boardText.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { boardModeOf } from './boardSetups.ts';
import { amountLine, positionText, type ChanceValue } from './chanceNumbers.ts';
import type { ColumnsClass } from './chartClasses.ts';
import { binomialSlices, geometric, poisson, RATE_GRID, SLICE_COUNTS, SLICES_RATE, type CountFamily, type CountModel } from './countFamilies.ts';
import type { Gridline } from './familySetups.ts';
import type { GuessGate } from './guessGate.ts';
import { isCountSetupId, type CountSetupId } from './setupIds.ts';
import { line } from './spokenParts.ts';
import { columnsOf, validateAxis, type Lump, type SupportAxis } from './supportAxis.ts';

export { isCountSetupId, type CountSetupId };

interface DialValues {
	/** The family's parameter at each position. */
	values: readonly Fraction[];
	/** The position in `values` the board opens on. */
	opening: number;
}

/** The slider that sets the family's parameter: λ on `poisson-rate`. */
export interface SliderDial extends DialValues {
	kind: 'slider';
	label: SpokenLine;
	/** The readout beside the slider, and what a screen reader hears instead. */
	format: (value: Fraction) => string;
	describe: (value: Fraction) => string;
}

/** A parameter the reader never slides: p is 1/6 on `first-six`. */
export interface HiddenDial extends DialValues {
	kind: 'hidden';
}

export type CountDial = SliderDial | HiddenDial;

/** The state fields Check may set. */
export type CountCheckEffect = Readonly<{ dial?: number; read: number; tail?: number }>;

export interface CountGate extends GuessGate {
	onCheck: CountCheckEffect;
}

export interface CountPreset {
	id: string;
	label: SpokenLine;
	/** The dial position it sets. */
	dial: number;
}

export interface CountSetup {
	id: CountSetupId;
	family: CountFamily;
	dial: CountDial;
	axis: SupportAxis;
	/** The fixed top of the scale. Every reachable column fits under it, so the scale never moves. */
	yMax: Fraction;
	gridlines: readonly Gridline[];
	/** The value "Read the bar for" opens on. */
	readOpening: number;
	/** The tries the "More than" pair opens on; null when the board has no such pair. */
	tailOpening: number | null;
	/** Whether the chart marks μ. */
	mean: boolean;
	/** Whether the board offers the "Show the spread" switch. */
	spread: boolean;
	/** The guess the reader locks in first, and what it holds back. */
	gate: CountGate | null;
	/** The rate of a Poisson distribution outlined over the columns once Check has passed. */
	overlay: Fraction | null;
	presets: readonly CountPreset[];
}

const MAX_PRESETS = 4;
const HALF = fraction(1, 2);
/** Every reachable chance on these boards is at most 1/2. */
const HALF_SCALE: Pick<CountSetup, 'yMax' | 'gridlines'> = {
	yMax: HALF,
	gridlines: [
		{ value: fraction(1, 4), label: '0.25', solid: false },
		{ value: HALF, label: '0.5', solid: false },
	],
};

/** The column right after the last value: "16+" on the axis, "16 or more" in a sentence. */
const orMore = (from: number): Lump => ({ from, relation: '≥', short: `${from}+`, words: `${from} or more` });

const plain = (text: string): SpokenLine => ({ visible: text, spoken: text });

/** The position of a rate on the λ dial. */
function rateIndex(rate: number): number {
	const index = RATE_GRID.findIndex((value) => toNumber(value) === rate);
	if (index < 0) throw new Error(`countSetups: ${rate} is not on the rate dial`);
	return index;
}

/** The position of a number of slices on the slices dial. */
function slicesIndex(slices: (typeof SLICE_COUNTS)[number]): number {
	return SLICE_COUNTS.indexOf(slices);
}

const HOUR_SECONDS = 3600;

/** One slice of the hour: "15 minutes" long, so there is one "every 15 minutes"; "1 minute", "every minute". */
export function sliceLength(slices: number): { length: string; every: string } {
	const seconds = HOUR_SECONDS / slices;
	const [count, unit] = seconds < 60 ? [seconds, 'second'] : [seconds / 60, 'minute'];
	const length = plural(count, unit, `${unit}s`);
	return { length, every: count === 1 ? unit : length };
}

const slicesText = (slices: Fraction): string => `${positionText(slices)} slices, ${sliceLength(toNumber(slices)).length} each`;

export const COUNT_SETUPS: Readonly<Record<CountSetupId, CountSetup>> = {
	'stars-slices': {
		id: 'stars-slices',
		family: 'slices',
		dial: {
			kind: 'slider',
			values: SLICE_COUNTS.map((slices) => fraction(slices, 1)),
			opening: slicesIndex(4),
			label: plain('Slices in the hour'),
			format: slicesText,
			describe: slicesText,
		},
		axis: { first: 0, last: 11, lump: orMore(12), variable: plain('X'), unit: { one: 'star', many: 'stars' } },
		...HALF_SCALE,
		readOpening: 0,
		tailOpening: null,
		mean: false,
		spread: false,
		gate: {
			question: plain('Your guess for no stars in an hour, as the slices get finer'),
			options: [
				{ id: 'falls', label: plain('It keeps falling toward 0') },
				{ id: 'settles', label: plain('It rises, then settles') },
				{ id: 'same', label: plain('It stays the same') },
			],
			answer: 'settles',
			cover: { kind: 'dial-from', index: slicesIndex(6) },
			onCheck: { dial: slicesIndex(3600), read: 0 },
		},
		overlay: fraction(SLICES_RATE, 1),
		presets: [
			{ id: 'slices-4', label: plain('4 slices'), dial: slicesIndex(4) },
			{ id: 'slices-60', label: plain('60 slices'), dial: slicesIndex(60) },
			{ id: 'slices-3600', label: plain('3,600 slices'), dial: slicesIndex(3600) },
		],
	},
	'poisson-rate': {
		id: 'poisson-rate',
		family: 'poisson',
		dial: {
			kind: 'slider',
			values: RATE_GRID,
			opening: rateIndex(3),
			label: { visible: 'Average count λ', spoken: 'Average count lambda' },
			format: positionText,
			describe: (rate) => line('lambda ', amountLine(rate), ', so ', amountLine(rate), rate.numerator === rate.denominator ? ' star expected' : ' stars expected').spoken,
		},
		axis: { first: 0, last: 15, lump: orMore(16), variable: plain('X'), unit: { one: 'star', many: 'stars' } },
		...HALF_SCALE,
		readOpening: 3,
		tailOpening: null,
		mean: true,
		spread: true,
		gate: null,
		overlay: null,
		presets: [
			{ id: 'two-an-hour', label: plain('Two an hour'), dial: rateIndex(2) },
			{ id: 'shooting-stars', label: plain('Shooting stars: 3 an hour'), dial: rateIndex(3) },
			{ id: 'two-hours', label: plain('Two hours of stars'), dial: rateIndex(6) },
			{ id: 'eight-an-hour', label: plain('Eight an hour'), dial: rateIndex(8) },
		],
	},
	'first-six': {
		id: 'first-six',
		family: 'geometric',
		dial: { kind: 'hidden', values: [fraction(1, 6)], opening: 0 },
		axis: { first: 1, last: 15, lump: orMore(16), variable: plain('T'), unit: { one: 'roll', many: 'rolls' } },
		...HALF_SCALE,
		// Not roll 1: the pair says which bar it reads before Check, and roll 1 is the answer.
		readOpening: 2,
		tailOpening: 3,
		mean: true,
		spread: false,
		gate: {
			question: plain('Your guess for the most likely roll'),
			options: [
				{ id: 'roll-1', label: plain('Roll 1') },
				{ id: 'roll-3', label: plain('Roll 3') },
				{ id: 'roll-6', label: plain('Roll 6') },
			],
			answer: 'roll-1',
			cover: { kind: 'all' },
			onCheck: { read: 1, tail: 3 },
		},
		overlay: null,
		presets: [],
	},
};

/** The chances at one dial position. */
export function countModelAt({ family, dial: { values }, axis }: CountSetup, dial: number): CountModel {
	switch (family) {
		case 'poisson':
			return poisson(values[dial], axis);
		case 'geometric':
			return geometric(values[dial], axis);
		case 'slices':
			return binomialSlices(toNumber(values[dial]), axis);
	}
}

export const chanceNumber = (chance: ChanceValue): number => (chance.kind === 'exact' ? toNumber(chance.value) : chance.value);

/** Every column's chance, left to right, the lump's last. */
export const columnsOfModel = ({ bars, lump }: CountModel): readonly ChanceValue[] => (lump ? [...bars, lump] : bars);

const COLUMNS_CLASSES: Readonly<Record<number, ColumnsClass>> = { 13: 'is-c13', 16: 'is-c16', 17: 'is-c17' };

/** The class whose container queries thin this chart's labels. */
export function columnsClassOf(axis: SupportAxis): ColumnsClass {
	const found = COLUMNS_CLASSES[columnsOf(axis)];
	if (!found) throw new Error(`countSetups: no label-thinning class for ${columnsOf(axis)} columns`);
	return found;
}

/** The last value the read pair reaches: the "K or more" column's, when the axis has one. */
export const lastRead = (axis: SupportAxis): number => axis.lump?.from ?? axis.last;

const readable = (axis: SupportAxis, value: number): boolean => Number.isInteger(value) && value >= axis.first && value <= lastRead(axis);

/** "More than" runs from 0 tries to the last value: past it, the "K or more" column holds the rest. */
export const tailReaches = (axis: SupportAxis, tries: number): boolean => Number.isInteger(tries) && tries >= 0 && tries <= axis.last;

/** True when μ ± σ stays over the value columns, [first − 1/2, last + 1/2], never the lump; compared exactly by σ². */
function spreadFits({ mean, variance }: CountModel, { first, last }: SupportAxis): boolean {
	const room = [subtractFractions(mean, fraction(2 * first - 1, 2)), subtractFractions(fraction(2 * last + 1, 2), mean)];
	return room.every((distance) => distance.numerator >= 0 && compareFractions(variance, multiplyFractions(distance, distance)) <= 0);
}

const onDial = ({ dial }: CountSetup, position: number): boolean => Number.isInteger(position) && position >= 0 && position < dial.values.length;

/** The gate's first problem, or null: the answer is an option, and Check sets only values its controls can reach. */
function gateProblem(setup: CountSetup): string | null {
	const { axis, dial, gate, readOpening, tailOpening } = setup;
	if (!gate) return null;
	const { answer, cover, onCheck, options } = gate;
	if (new Set(options.map((option) => option.id)).size !== options.length) return 'has two guesses with the same id';
	if (!options.some((option) => option.id === answer)) return `has the answer "${answer}", which is not one of its guesses`;
	if (!readable(axis, onCheck.read)) return `has Check read ${onCheck.read}, outside ${axis.first} to ${lastRead(axis)}`;
	if (onCheck.tail !== undefined && (tailOpening === null || !tailReaches(axis, onCheck.tail))) return `has Check set More than ${onCheck.tail}, which its pair can't reach`;
	if (onCheck.dial !== undefined && !onDial(setup, onCheck.dial)) return `has Check set dial position ${onCheck.dial}, which is off the dial`;
	if (cover.kind === 'dial-from') {
		if (!onDial(setup, cover.index)) return `covers from dial position ${cover.index}, which is off the dial`;
		if (cover.index <= dial.opening) return `covers from dial position ${cover.index}, which hides its opening`;
	}
	if (cover.kind === 'all' && readOpening === onCheck.read) return `opens reading ${readOpening}, the bar Check reveals as the answer`;
	return null;
}

/** Throws, naming the setup and the first problem, so a bad setup fails before the board renders. */
export function validateCountSetup(setup: CountSetup): CountSetup {
	const fail = (problem: string) => {
		throw new Error(`CountBoard: setup "${setup.id}" ${problem}.`);
	};
	const { dial, axis, presets, readOpening, tailOpening } = setup;
	validateAxis(axis, setup.id);
	columnsClassOf(axis);
	if (!onDial(setup, dial.opening)) fail(`opens at dial position ${dial.opening}, which is off the dial`);
	if (!readable(axis, readOpening)) fail(`opens reading ${readOpening}, outside ${axis.first} to ${lastRead(axis)}`);
	if (tailOpening !== null && !tailReaches(axis, tailOpening)) fail(`opens at More than ${tailOpening}, outside 0 to ${axis.last}`);
	const badGate = gateProblem(setup);
	if (badGate) fail(badGate);
	if (presets.length > MAX_PRESETS) fail(`has ${presets.length} presets, more than ${MAX_PRESETS}`);
	for (const preset of presets) if (!onDial(setup, preset.dial)) fail(`has preset "${preset.id}" off the dial`);
	if (new Set(presets.map((preset) => preset.dial)).size !== presets.length) fail('has two presets at the same dial position');
	if (new Set(presets.map((preset) => preset.id)).size !== presets.length) fail('has two presets with the same id');
	const top = toNumber(setup.yMax);
	const drawnOver = setup.overlay ? poisson(setup.overlay, axis) : null;
	if (drawnOver && columnsOfModel(drawnOver).some((chance) => chanceNumber(chance) > top)) fail('draws its outline above its scale');
	dial.values.forEach((value, position) => {
		const model = countModelAt(setup, position);
		const at = `at dial value ${positionText(value)}`;
		if (columnsOfModel(model).some((chance) => chanceNumber(chance) > top)) fail(`draws a column above its scale ${at}`);
		if (setup.spread && !spreadFits(model, axis)) fail(`draws μ ± σ past the value columns ${at}`);
	});
	return setup;
}

/** Returns for a count setup's id; throws the unknown-id message, or names the mode a known id belongs to. */
export function assertCountSetupId(id: string): asserts id is CountSetupId {
	if (isCountSetupId(id)) return;
	throw new Error(`CountBoard: setup "${id}" belongs to the ${boardModeOf(id)} mode`);
}

const validated = new Map<CountSetupId, CountSetup>();

export function getCountSetup(id: CountSetupId): CountSetup {
	const known = validated.get(id);
	if (known) return known;
	if (!isCountSetupId(id)) throw new Error(`CountBoard: unknown setup "${String(id)}"`);
	const setup = validateCountSetup(COUNT_SETUPS[id]);
	validated.set(id, setup);
	return setup;
}
