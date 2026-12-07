// The sums-mode setups (decision 0027): two dice as a grid of pairs and a chart of their totals, behind a one-shot guess.
// Every setup is validated over every pairing it can show before it renders.
import { compareFractions, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { boardModeOf } from './boardSetups.ts';
import type { Gridline } from './familySetups.ts';
import type { GuessGate } from './guessGate.ts';
import { pairMoments, totals, type PairMoments, type PairingId } from './pairings.ts';
import { isSumSetupId, type SumSetupId } from './setupIds.ts';
import { validateAxis, type SupportAxis } from './supportAxis.ts';

export { isSumSetupId, type SumSetupId };

/** What Check sets besides uncovering: the total the reader is shown first, or the spread. */
export type SumCheckEffect = { readonly read?: number; readonly spreadShown?: true };

export interface SumPreset {
	id: PairingId;
	label: SpokenLine;
}

export interface SumSetup {
	id: SumSetupId;
	/** The pairing the board opens on. */
	pairing: PairingId;
	axis: SupportAxis;
	/** The fixed top of the scale. Every reachable column fits under it, so the scale never moves. */
	yMax: Fraction;
	gridlines: readonly Gridline[];
	/** The total "Read the total" opens on. */
	readOpening: number;
	gate: GuessGate & { onCheck: SumCheckEffect };
	/** Whether the board marks μ and offers the "Show the spread" switch, both after Check. */
	spread: boolean;
	/** The pairings the reader can switch between after Check; with none the board keeps its opening one. */
	presets: readonly SumPreset[];
}

const MAX_PRESETS = 4;

const plain = (text: string): SpokenLine => ({ visible: text, spoken: text });

/** Every total of two dice has its own column, so there is no "or more" column. */
const TOTALS_AXIS: SupportAxis = { first: 2, last: 12, lump: null, variable: { visible: 'X + Y', spoken: 'X plus Y' }, unit: { one: 'total', many: 'totals' } };

export const SUM_SETUPS: Readonly<Record<SumSetupId, SumSetup>> = {
	'two-dice-sum': {
		id: 'two-dice-sum',
		pairing: 'two-dice',
		axis: TOTALS_AXIS,
		yMax: fraction(1, 5),
		gridlines: [
			{ value: fraction(1, 10), label: '0.1', solid: false },
			{ value: fraction(1, 5), label: '0.2', solid: false },
		],
		// Not 7: the covered board's "Reading total 7." would name the answer.
		readOpening: 2,
		gate: {
			question: plain('Your guess for the totals'),
			options: [
				{ id: 'equal', label: plain('Every total is equally likely') },
				{ id: 'tie', label: plain('6, 7 and 8 tie, each about three times as likely as 12') },
				{ id: 'seven', label: plain('7 alone, six times as likely as 12') },
			],
			answer: 'seven',
			cover: { kind: 'all' },
			onCheck: { read: 7 },
		},
		spread: false,
		presets: [],
	},
	'dice-pairings': {
		id: 'dice-pairings',
		pairing: 'two-dice',
		axis: TOTALS_AXIS,
		// Mirror's one total has chance 1.
		yMax: fraction(1, 1),
		gridlines: [
			{ value: fraction(1, 4), label: '0.25', solid: false },
			{ value: fraction(1, 2), label: '0.5', solid: false },
			{ value: fraction(3, 4), label: '0.75', solid: false },
			{ value: fraction(1, 1), label: '1', solid: false },
		],
		readOpening: 7,
		gate: {
			question: { visible: 'Your guess for the standard deviation σ of the total', spoken: 'Your guess for the standard deviation sigma of the total' },
			options: [
				{ id: 'one-die', label: plain('About 1.7, the same as one die') },
				{ id: 'between', label: plain('About 2.4') },
				{ id: 'twice', label: plain('About 3.4, twice one die') },
			],
			answer: 'between',
			cover: { kind: 'marks' },
			onCheck: { spreadShown: true },
		},
		spread: true,
		presets: [
			{ id: 'two-dice', label: plain('Two dice') },
			{ id: 'copy', label: plain('Copy') },
			{ id: 'mirror', label: plain('Mirror') },
		],
	},
};

/** The pairings the board can show. */
const pairingsOf = (setup: SumSetup): readonly PairingId[] => (setup.presets.length === 0 ? [setup.pairing] : setup.presets.map((preset) => preset.id));

/**
 * True when μ ± σ stays over the columns, [first − 1/2, last + 1/2]; compared exactly by σ². A column for every total
 * isn't enough: (1, 1), (5, 6), (6, 5) and (6, 6) would put μ + σ near 13.06.
 */
export function spreadFits({ meanTotal, varianceTotal }: Pick<PairMoments, 'meanTotal' | 'varianceTotal'>, { first, last }: SupportAxis): boolean {
	const room = [subtractFractions(meanTotal, fraction(2 * first - 1, 2)), subtractFractions(fraction(2 * last + 1, 2), meanTotal)];
	return room.every((distance) => distance.numerator >= 0 && compareFractions(varianceTotal, multiplyFractions(distance, distance)) <= 0);
}

/** Throws, naming the setup and the first problem, so a bad setup fails before the board renders. */
export function validateSumSetup(setup: SumSetup): SumSetup {
	const fail = (problem: string) => {
		throw new Error(`SumBoard: setup "${setup.id}" ${problem}.`);
	};
	const { axis, gate, presets, readOpening, spread } = setup;
	const range = `${axis.first} to ${axis.last}`;
	const onAxis = (total: number) => Number.isInteger(total) && total >= axis.first && total <= axis.last;
	if (axis.lump) fail(`has an "or more" column; the totals of two dice end at 12`);
	validateAxis(axis, setup.id);
	if (!onAxis(readOpening)) fail(`opens reading ${readOpening}, outside ${range}`);

	if (presets.length > MAX_PRESETS) fail(`has ${presets.length} presets, more than ${MAX_PRESETS}`);
	if (new Set(presets.map((preset) => preset.id)).size !== presets.length) fail('has two presets for the same pairing');
	if (!pairingsOf(setup).includes(setup.pairing)) fail(`has no preset for its opening pairing "${setup.pairing}"`);

	if (gate.cover.kind !== 'all' && gate.cover.kind !== 'marks') fail(`has a "${gate.cover.kind}" cover, which this mode doesn't draw`);
	if (gate.onCheck.spreadShown && !spread) fail("has Check turn on a spread it doesn't have");
	if (gate.cover.kind === 'marks' && !spread) fail('has a "marks" cover but marks no mean or spread');
	if (new Set(gate.options.map((option) => option.id)).size !== gate.options.length) fail('has two options with the same id');
	if (!gate.options.some((option) => option.id === gate.answer)) fail(`has the answer "${gate.answer}", which is not one of its options`);
	const { read } = gate.onCheck;
	if (read !== undefined && !onAxis(read)) fail(`has Check set the total ${read}, outside ${range}`);
	if (gate.cover.kind === 'all' && read === readOpening) fail(`opens reading ${readOpening}, the total Check sets`);

	for (const pairing of pairingsOf(setup)) {
		const { bars } = totals(pairing);
		const missing = bars.find((bar) => !onAxis(bar.value));
		if (missing) fail(`has no column for the total ${missing.value}`);
		if (bars.some((bar) => toNumber(bar.probability) > toNumber(setup.yMax))) fail(`draws a column above its scale with the pairing "${pairing}"`);
		if (spread && !spreadFits(pairMoments(pairing), axis)) fail(`draws μ ± σ past the columns with the pairing "${pairing}"`);
	}
	return setup;
}

/** Returns for a sums setup's id; throws the unknown-id message, or names the mode a known id belongs to. */
export function assertSumSetupId(id: string): asserts id is SumSetupId {
	if (isSumSetupId(id)) return;
	throw new Error(`SumBoard: setup "${id}" belongs to the ${boardModeOf(id)} mode`);
}

const validated = new Map<SumSetupId, SumSetup>();

export function getSumSetup(id: SumSetupId): SumSetup {
	const known = validated.get(id);
	if (known) return known;
	if (!isSumSetupId(id)) throw new Error(`SumBoard: unknown setup "${String(id)}"`);
	const setup = validateSumSetup(SUM_SETUPS[id]);
	validated.set(id, setup);
	return setup;
}
