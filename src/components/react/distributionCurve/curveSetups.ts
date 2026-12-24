// The DistributionCurve setups (decision 0035) and their validator, which runs at import over every state a setup can
// reach and throws naming the setup, so a bad setup fails the build before any board renders.
import { compareFractions, fraction, multiplyFractions, subtractFractions, toNumber, type Fraction } from '../boardMath.ts';
import type { SpokenLine } from '../guided/spokenLine.ts';
import { countChanceLine, positionText, ratioLine } from '../distributionBoard/chanceNumbers.ts';
import { QUARTERS_PER_CM, RULER_CM } from '../distributionBoard/density.ts';
import { SHAPES } from '../distributionBoard/densitySetups.ts';
import type { Gridline } from '../distributionBoard/familySetups.ts';
import { gateProblem, type CoverRule, type GuessGate } from '../distributionBoard/guessGate.ts';
import { line } from '../distributionBoard/spokenParts.ts';
import { bareFraction, labelsValue, stopsOf, validateCurveAxis, type ContinuousAxis, type CurveAxis, type DiscreteAxis } from './curveAxis.ts';
import { BETA_EXACT_LIMIT, betaShape, exponentialShape, sandShape, valueOf, WAIT_AXIS_END, type CurveShape, type SandId } from './curveShapes.ts';
import type { CurveSetupId } from './curveSetupIds.ts';
import { PLOT_REM } from './runningTotal.ts';
import { coinsModel, firstSixModel, readingStops, type StairsModel } from './stairsModel.ts';
import { waitedView } from './waitedView.ts';

/** "Show as": bars or a curve, and the running total. */
export type CurveStage = 'bars' | 'curve' | 'running';
const STAGES: readonly CurveStage[] = ['bars', 'curve', 'running'];
/** The "Show as" options' names, shown on the buttons and spoken when the view changes; the running total's names its scale too. */
export const STAGE_LABELS: Readonly<Record<CurveStage, string>> = { bars: 'Bars', curve: 'Curve', running: 'Running total' };

export type CurveControlId = 'stage' | 'waited' | 'heads' | 'tails' | 'guess' | 'check' | 'readAt' | 'readBack' | 'from' | 'to' | 'spread' | 'presets' | 'table';
/** The tray, in one order (spec "The tray"): the question before the readings it unlocks, "Show as" first. */
export const TRAY_ORDER: readonly CurveControlId[] = ['stage', 'waited', 'heads', 'tails', 'guess', 'check', 'readAt', 'readBack', 'from', 'to', 'spread', 'presets', 'table'];

/** The covers a curve board draws; the count mode's `dial-from` and the sums mode's `marks` would leave its chart showing. */
const CURVE_COVERS: readonly CoverRule['kind'][] = ['all', 'conditional', 'stage', 'controls'];

/** A board offers at most this many presets, as every published board does; check-boards ties it to sharedState's. */
export const MAX_PRESETS = 4;

interface PresetName {
	id: string;
	label: SpokenLine;
}

/** A density, drawn as a curve over a continuous axis. */
export interface ShapePreset extends PresetName {
	shape: CurveShape;
}

/** A count, drawn as bars and as the stairs of its running total over a discrete axis. */
export interface StairsPreset extends PresetName {
	model: StairsModel;
	/** Its own axis where it counts something else than the setup's other presets; without one it shares the setup's. */
	axis?: DiscreteAxis;
	/** Where the preset puts `Read at`, as a position in its own stops. */
	readAt: number;
}

/** The belief about a bent coin's chance of heads after the flips seen, from a flat start. */
export interface BeliefPreset extends ShapePreset {
	seen: Readonly<{ heads: number; tails: number }>;
}

export type CurvePreset = ShapePreset | StairsPreset | BeliefPreset;
export const isStairsPreset = (preset: CurvePreset): preset is StairsPreset => 'model' in preset;
/** The axis a preset is drawn on. Only a preset that changes the variable itself has its own (decision 0035 item 3). */
export const axisOf = (axis: CurveAxis, preset: CurvePreset): CurveAxis => (isStairsPreset(preset) ? (preset.axis ?? axis) : axis);
export const isBeliefPreset = (preset: CurvePreset): preset is BeliefPreset => 'seen' in preset;

/**
 * What Check sets: From and To, as stop positions (To's last one is the lump, "beyond"); the wait, as its position; the
 * answer stage and `Read at`'s position on it; or the flips seen.
 */
export type CurveCheckEffect = Readonly<{ from: number; to: number }> | Readonly<{ waited: number }> | Readonly<{ stage: CurveStage; readAt: number }> | Readonly<{ heads: number; tails: number }>;

export interface CurveGate extends GuessGate {
	onCheck: CurveCheckEffect;
}

/** What the board opens on, and Reset restores. */
export interface CurveOpening {
	preset: string;
	stage: CurveStage;
	/** `Read at`, as a position in the opening preset's stops; 0 on a setup without it. */
	readAt: number;
	/** From and To, as stop positions; 0 on a setup without them. */
	from: number;
	to: number;
	/** "Minutes already waited", as a position in the setup's waits; 0 on a setup without it. */
	waited: number;
}

export interface CurveSetup {
	id: CurveSetupId;
	axis: CurveAxis;
	/** The bars' or curve's fixed scale; every reachable drawn height fits under it, so it never moves. A running total has its own (scaleOf). */
	yMax: Fraction;
	gridlines: readonly Gridline[];
	stages: readonly CurveStage[];
	/** Stages that would answer the question, so they wait for Check (0013). */
	waitsForCheck: readonly CurveStage[];
	/** The setup's own controls, in the tray's order; controlsFor drops the ones the gate holds back. */
	controls: readonly CurveControlId[];
	/** The minutes "Minutes already waited" stops at, or null on a setup without it. */
	waits: readonly Fraction[] | null;
	/** The most "Heads seen", and the most "Tails seen", that add to the opening preset's curve; null on a setup without them. */
	flips: number | null;
	/** The chances "Read back from a chance" steps through and the one it opens on, or null on a setup without it. */
	readBack: Readonly<{ chances: readonly Fraction[]; opening: number }> | null;
	gate: CurveGate | null;
	presets: readonly CurvePreset[];
	opening: CurveOpening;
}

const ZERO = fraction(0, 1);

/** From's stops, then To's, which add the lump slot ("beyond") on an axis with a lump. */
export function stretchPositions(axis: CurveAxis): { from: number; to: number } {
	if (axis.kind !== 'continuous') throw new Error('curveSetups.stretchPositions: From and To need a continuous axis');
	const stops = stopsOf(axis).length;
	return { from: stops, to: stops + (axis.lump ? 1 : 0) };
}

/** The positions `Read at` stops at on a preset: only values it can take, with half a step past each end. */
export const readStopsOf = (axis: CurveAxis, preset: CurvePreset): Fraction[] => (isStairsPreset(preset) ? readingStops(preset.model) : stopsOf(axis));

export interface Scale {
	yMax: Fraction;
	gridlines: readonly Gridline[];
}

const ONE = fraction(1, 1);
/** A dotted gridline labeled as a fraction: "1/4", "1". */
const fractionGridline = (value: Fraction): Gridline => ({ value, label: bareFraction(value).visible, solid: false });
/** Every running total runs from 0 to 1. */
const RUNNING_SCALE: Scale = {
	yMax: ONE,
	gridlines: [...[1, 2, 3].map((quarter) => fraction(quarter, 4)), ONE].map(fractionGridline),
};

/** The height scale a stage is drawn on. */
export const scaleOf = ({ yMax, gridlines }: CurveSetup, stage: CurveStage): Scale => (stage === 'running' ? RUNNING_SCALE : { yMax, gridlines });

const within = (position: number, count: number): boolean => Number.isInteger(position) && position >= 0 && position < count;

// ---- cdf-stairs (C board 1) ----

/** One axis for 4 and 10 coins, so the two compare; 4 coins leaves the columns past 4 empty. */
const COIN_AXIS: DiscreteAxis = { kind: 'discrete', support: { first: 0, last: 10, lump: null, variable: line('X'), unit: { one: 'head', many: 'heads' } } };
/** Taller than every bar: 4 coins' middle one stands at 3/8. */
const COIN_SCALE_TOP = fraction(1, 2);
/** No chance here equals a running total, so a reading across always meets a step between its two levels. */
const CHANCES_TO_READ = [fraction(1, 20), fraction(1, 4), fraction(1, 2), fraction(3, 4), fraction(19, 20)];

/** A position on `Read at`, from the value it stands on: the first stop is half a value before the axis starts. */
const readingStop = ({ support }: DiscreteAxis, value: number): number => 2 * (value - support.first) + 1;
const headsStop = (heads: number): number => readingStop(COIN_AXIS, heads);

const coinsPreset = (coins: 4 | 10, heads: number): StairsPreset => ({ id: `coins-${coins}`, label: line(`${coins} coins`), model: coinsModel(coins), readAt: headsStop(heads) });

/** Rolls, not heads, so the preset has an axis of its own: the geometric page's. */
const ROLL_AXIS: DiscreteAxis = { kind: 'discrete', support: { first: 1, last: 15, lump: { from: 16, relation: '≥', short: '16+', words: '16 or more' }, variable: line('T'), unit: { one: 'roll', many: 'rolls' } } };

const firstSixPreset = (rolls: number): StairsPreset => ({ id: 'first-six', label: line('First six'), model: firstSixModel(ROLL_AXIS.support), axis: ROLL_AXIS, readAt: readingStop(ROLL_AXIS, rolls) });

// ---- cdf-sand (C board 2) ----

/** The published sand board's ruler, read at every quarter centimeter. */
const RULER_AXIS: ContinuousAxis = {
	kind: 'continuous',
	from: ZERO,
	to: fraction(RULER_CM, 1),
	step: fraction(1, QUARTERS_PER_CM),
	lump: null,
	variable: line('X'),
	unit: { one: 'cm', many: 'cm' },
	per: line('per cm'),
	noun: 'of the sand',
	ticks: Array.from({ length: RULER_CM + 1 }, (_, cm) => ({ at: fraction(cm, 1), label: positionText(fraction(cm, 1)) })),
};
/** The two heaps' tallest point, 1/2 per cm. */
const SAND_SCALE_TOP = fraction(1, 2);

/** A position on the ruler's stops, from its centimeters. */
const rulerStop = (cm: number): number => cm * QUARTERS_PER_CM;

const sandPreset = (id: SandId): ShapePreset => ({ id, label: line(SHAPES[id].name), shape: sandShape(id) });

// ---- bus-wait (E board 1) ----

/** One stop every 2.5 minutes, 0 to 40. */
const WAIT_STEP = fraction(5, 2);
/** The tallest any exponential preset stands: 0.2 per minute, at 0 on Every 5 minutes. */
const WAIT_SCALE_TOP = fraction(1, 5);
const WAIT_GRIDLINES = [fraction(1, 10), WAIT_SCALE_TOP];

const WAIT_AXIS: ContinuousAxis = {
	kind: 'continuous',
	from: ZERO,
	to: WAIT_AXIS_END,
	step: WAIT_STEP,
	lump: { from: toNumber(WAIT_AXIS_END), relation: '>', short: `>${positionText(WAIT_AXIS_END)}`, words: `more than ${positionText(WAIT_AXIS_END)}` },
	variable: line('T'),
	unit: { one: 'minute', many: 'minutes' },
	per: line('per minute'),
	noun: 'of the waits',
	// No "40": the end-aligned ">40" is wider than its slot, and a centered "40" would overlap it at every width.
	ticks: [0, 10, 20, 30].map((minutes) => ({ at: fraction(minutes, 1), label: positionText(fraction(minutes, 1)) })),
};

/** "Every 10 minutes": buses at rate 1/10 a minute. */
function busPreset(meanMinutes: number): ShapePreset {
	const label = `Every ${meanMinutes} minutes`;
	return { id: `every-${meanMinutes}`, label: line(label), shape: exponentialShape(fraction(1, meanMinutes)) };
}

const WAIT_SCALE = { axis: WAIT_AXIS, yMax: WAIT_SCALE_TOP, gridlines: WAIT_GRIDLINES.map((value) => ({ value, label: positionText(value), solid: false })) };

// ---- bus-memory (E board 2) ----

const MINUTES_WAITED = [0, 5, 10, 15, 20].map((minutes) => fraction(minutes, 1));

// ---- beta-flips and beta-sure (B boards 1 and 2) ----

/** A coin's chance of heads, read at every sixteenth. Its heights are bare numbers. */
const CHANCE_AXIS: ContinuousAxis = {
	kind: 'continuous',
	from: ZERO,
	to: ONE,
	step: fraction(1, 16),
	lump: null,
	variable: line('X'),
	unit: { one: '', many: '' },
	per: line(''),
	noun: 'of the belief',
	ticks: [0, 1, 2, 3, 4].map((quarter) => fraction(quarter, 4)).map((at) => ({ at, label: bareFraction(at).visible })),
};
/** The tallest a beta curve stands on either beta board: exactly 6, after 5 heads or 5 tails and none of the other. */
const BETA_SCALE_TOP = 6;
/** The flips of each side a reader can add: past 5 and 5 the heights would no longer be exact. */
const MOST_FLIPS = 5;

/** The belief about a coin's chance of heads after these flips, from a flat start. */
export const beliefAfter = (heads: number, tails: number): CurveShape => betaShape(heads + 1, tails + 1);

const beliefPreset = (id: string, label: string, heads: number, tails: number): BeliefPreset => ({ id, label: line(label), shape: beliefAfter(heads, tails), seen: { heads, tails } });
const NO_FLIPS = beliefPreset('no-flips', 'No flips', 0, 0);

const BETA_SCALE = { axis: CHANCE_AXIS, yMax: fraction(BETA_SCALE_TOP, 1), gridlines: Array.from({ length: BETA_SCALE_TOP }, (_, index) => fractionGridline(fraction(index + 1, 1))) };

/** 1/2 as a position on the chance axis: 8 sixteenths. */
const ONE_HALF_STOP = 8;

export const CURVE_SETUPS: Readonly<Record<CurveSetupId, CurveSetup>> = {
	'cdf-stairs': {
		id: 'cdf-stairs',
		axis: COIN_AXIS,
		yMax: COIN_SCALE_TOP,
		gridlines: [fraction(1, 4), COIN_SCALE_TOP].map((value) => ({ value, label: positionText(value), solid: false })),
		stages: ['bars', 'running'],
		waitsForCheck: ['running'],
		controls: ['stage', 'guess', 'check', 'readAt', 'readBack', 'presets', 'table'],
		waits: null,
		flips: null,
		readBack: { chances: CHANCES_TO_READ, opening: 2 },
		gate: {
			question: line('Your guess for the running total at 2.5 heads'),
			options: [
				{ id: 'bar', label: countChanceLine(6, 16) },
				{ id: 'total', label: ratioLine(11, 16) },
				{ id: 'between', label: line('Between ', ratioLine(11, 16), ' and ', ratioLine(15, 16)) },
			],
			answer: 'total',
			cover: { kind: 'stage' },
			onCheck: { stage: 'running', readAt: headsStop(2.5) },
		},
		presets: [coinsPreset(4, 2.5), coinsPreset(10, 4), firstSixPreset(4)],
		opening: { preset: 'coins-4', stage: 'bars', readAt: headsStop(2), from: 0, to: 0, waited: 0 },
	},
	'cdf-sand': {
		id: 'cdf-sand',
		axis: RULER_AXIS,
		yMax: SAND_SCALE_TOP,
		gridlines: [fraction(1, 4), SAND_SCALE_TOP].map(fractionGridline),
		stages: ['curve', 'running'],
		waitsForCheck: ['running'],
		controls: ['stage', 'guess', 'check', 'readAt', 'presets', 'table'],
		waits: null,
		flips: null,
		readBack: null,
		gate: {
			question: line('Your guess for where the running total climbs fastest'),
			options: [
				{ id: 'zero', label: line('Near 0 cm') },
				{ id: 'one', label: line('Near 1 cm') },
				{ id: 'four', label: line('Near 4 cm') },
			],
			answer: 'one',
			cover: { kind: 'stage' },
			onCheck: { stage: 'running', readAt: rulerStop(1) },
		},
		presets: [sandPreset('even'), sandPreset('heap'), sandPreset('lopsided')],
		opening: { preset: 'lopsided', stage: 'curve', readAt: rulerStop(2), from: 0, to: 0, waited: 0 },
	},
	'bus-wait': {
		id: 'bus-wait',
		...WAIT_SCALE,
		stages: ['curve'],
		waitsForCheck: [],
		controls: ['guess', 'check', 'from', 'to', 'spread', 'presets', 'table'],
		waits: null,
		flips: null,
		readBack: null,
		gate: {
			question: line('Your guess for the most likely stretch'),
			options: [
				{ id: 'zero', label: line('0 to 2.5 minutes') },
				{ id: 'five', label: line('5 to 7.5 minutes') },
				{ id: 'ten', label: line('10 to 12.5 minutes, around the average') },
			],
			answer: 'zero',
			cover: { kind: 'all' },
			// 0 to 2.5 minutes: the stretch the answer names.
			onCheck: { from: 0, to: 1 },
		},
		presets: [busPreset(10), busPreset(5), busPreset(20)],
		opening: { preset: 'every-10', stage: 'curve', readAt: 0, from: 0, to: 1, waited: 0 },
	},
	'bus-memory': {
		id: 'bus-memory',
		...WAIT_SCALE,
		stages: ['curve'],
		waitsForCheck: [],
		controls: ['waited', 'guess', 'check', 'table'],
		waits: MINUTES_WAITED,
		flips: null,
		readBack: null,
		gate: {
			question: line('Your guess: after 10 minutes with no bus, the chance of more than 10 more minutes is'),
			options: [
				{ id: 'higher', label: line('Higher than at the start: a bus is due') },
				{ id: 'same', label: line('The same as at the start') },
				{ id: 'lower', label: line('Lower than at the start') },
			],
			answer: 'same',
			cover: { kind: 'conditional' },
			// 10 minutes waited: the wait the question asks about.
			onCheck: { waited: 2 },
		},
		// One wait to test, so no preset buttons.
		presets: [busPreset(10)],
		opening: { preset: 'every-10', stage: 'curve', readAt: 0, from: 0, to: 0, waited: 0 },
	},
	'beta-flips': {
		id: 'beta-flips',
		...BETA_SCALE,
		stages: ['curve'],
		waitsForCheck: [],
		controls: ['heads', 'tails', 'guess', 'check', 'table'],
		waits: null,
		flips: MOST_FLIPS,
		readBack: null,
		gate: {
			question: line('Your guess for where the curve is tallest after 3 heads and 1 tail'),
			options: [
				{ id: 'half', label: line('At ', bareFraction(fraction(1, 2))) },
				{ id: 'two-thirds', label: line('At ', bareFraction(fraction(2, 3))) },
				{ id: 'three-quarters', label: line('At ', bareFraction(fraction(3, 4))) },
			],
			answer: 'three-quarters',
			cover: { kind: 'controls' },
			onCheck: { heads: 3, tails: 1 },
		},
		// The flat start the flips add to, so no preset buttons.
		presets: [NO_FLIPS],
		opening: { preset: NO_FLIPS.id, stage: 'curve', readAt: 0, from: 0, to: 0, waited: 0 },
	},
	'beta-sure': {
		id: 'beta-sure',
		...BETA_SCALE,
		stages: ['curve', 'running'],
		waitsForCheck: ['running'],
		// From and To shade the curve and Read at reads the running total, so each view has one ochre mark.
		controls: ['stage', 'guess', 'check', 'readAt', 'from', 'to', 'spread', 'presets', 'table'],
		waits: null,
		flips: null,
		readBack: null,
		gate: {
			question: line('Your guess for the chance that X is below ', bareFraction(fraction(1, 2))),
			options: [
				{ id: 'one-in-50', label: line('About 1 in 50') },
				{ id: 'one-in-5', label: line('About 1 in 5') },
				{ id: 'one-in-2', label: line('About 1 in 2') },
			],
			answer: 'one-in-5',
			cover: { kind: 'all' },
			onCheck: { from: 0, to: ONE_HALF_STOP },
		},
		presets: [NO_FLIPS, beliefPreset('three-one', '3 heads 1 tail', 3, 1), beliefPreset('thirty-ten', '30 heads 10 tails', 30, 10)],
		opening: { preset: 'three-one', stage: 'curve', readAt: ONE_HALF_STOP, from: 0, to: ONE_HALF_STOP, waited: 0 },
	},
};

// ---- Validation ----

/** μ ± σ inside [from, to], compared exactly by σ², so the spread never runs over the lump or off the axis. */
function spreadInside(mean: Fraction, variance: Fraction, axis: ContinuousAxis): boolean {
	const room = [subtractFractions(mean, axis.from), subtractFractions(axis.to, mean)];
	return room.every((distance) => distance.numerator >= 0 && compareFractions(variance, multiplyFractions(distance, distance)) <= 0);
}

const shapePresets = (presets: readonly CurvePreset[]): ShapePreset[] => presets.filter((preset): preset is ShapePreset => !isStairsPreset(preset));

/** The tallest height a preset draws: its curve, its peak and its lump column (the tail spread over one slot). */
function tallestDrawn(shape: CurveShape, axis: ContinuousAxis): number {
	const peak = shape.peak();
	const tail = shape.tail();
	const lumpHeight = tail && axis.lump ? valueOf(tail) / toNumber(axis.step) : 0;
	return Math.max(...shape.drawPoints(axis).map(([, height]) => height), peak ? valueOf(peak.height) : 0, lumpHeight);
}

/** The gate's own rules (guessGate), and a cover this island knows how to draw. */
function curveGateProblem({ gate }: CurveSetup): string | null {
	if (!gate) return null;
	return CURVE_COVERS.includes(gate.cover.kind) ? gateProblem(gate) : `has a "${gate.cover.kind}" cover, which no curve board draws`;
}

function controlsProblem({ controls }: CurveSetup): string | null {
	const order = controls.map((control) => TRAY_ORDER.indexOf(control));
	if (order.some((place, index) => index > 0 && place <= order[index - 1])) return 'lists its controls out of the tray order';
	return null;
}

function stagesProblem({ stages, waitsForCheck, opening }: CurveSetup): string | null {
	if (stages.length === 0 || stages.some((stage) => !STAGES.includes(stage))) return `has the stages ${stages.join(', ')}`;
	if (!stages.includes(opening.stage)) return `opens on the stage "${opening.stage}", which it doesn't have`;
	const missing = waitsForCheck.find((stage) => !stages.includes(stage));
	return missing ? `holds back the stage "${missing}", which it doesn't have` : null;
}

function presetsProblem({ presets, opening }: CurveSetup): string | null {
	if (presets.length > MAX_PRESETS) return `has ${presets.length} presets, more than ${MAX_PRESETS}`;
	if (new Set(presets.map((preset) => preset.id)).size !== presets.length) return 'has two presets with the same id';
	return presets.some((preset) => preset.id === opening.preset) ? null : `opens on preset "${opening.preset}", which is not one of its presets`;
}

/** What the gridline gutter holds in its mono type: the count boards' "0.25". */
const MAX_GRIDLINE_LABEL_LENGTH = 4;
/** A gridline label's room: its line height, its rise off its own line and a 0.125rem gap to the next. */
const GRIDLINE_LABEL_REM = 0.6875 + 0.0625 + 0.125;

/** Each stage's gridlines carry their own values, in labels that fit the gutter and clear each other. */
function gridlinesProblem(setup: CurveSetup): string | null {
	for (const stage of setup.stages) {
		const { yMax, gridlines } = scaleOf(setup, stage);
		const high = gridlines.find((gridline) => compareFractions(gridline.value, yMax) > 0);
		if (high) return `has the gridline ${high.label} above its scale`;
		const mislabeled = gridlines.find(({ value, label }) => !labelsValue(label, value));
		if (mislabeled) return `has the gridline at ${positionText(mislabeled.value)} labeled "${mislabeled.label}"`;
		const wide = gridlines.find(({ label }) => label.length > MAX_GRIDLINE_LABEL_LENGTH);
		if (wide) return `has the gridline label "${wide.label}", longer than the ${MAX_GRIDLINE_LABEL_LENGTH} characters its gutter holds`;
		const heights = gridlines.map(({ value }) => (toNumber(value) / toNumber(yMax)) * PLOT_REM);
		const crowded = heights.findIndex((height, index) => index > 0 && height - heights[index - 1] < GRIDLINE_LABEL_REM);
		if (crowded > 0) return `has the gridline labels "${gridlines[crowded - 1].label}" and "${gridlines[crowded].label}" too close together`;
	}
	return null;
}

/** Every bar and lump on the preset's axis and under the scale, and a running total that ends, lump included, at exactly 1. */
function stairsDrawingProblem({ id, axis: shared, yMax, presets }: CurveSetup): string | null {
	if (shared.kind !== 'discrete') return 'needs a discrete axis for its bars';
	for (const preset of presets) {
		if (!isStairsPreset(preset)) return `has "${preset.id}", a curve on an axis of whole values`;
		const axis = preset.axis ?? shared;
		validateCurveAxis(axis, id);
		const { bars } = preset.model;
		const rest = preset.model.lump ?? ZERO;
		if (bars.some(({ value }) => value < axis.support.first || value > axis.support.last)) return `has "${preset.id}", whose values run past its axis`;
		if ((axis.support.lump === null) !== (rest.numerator === 0)) return `has "${preset.id}", whose axis and bars don't agree on a "more" column`;
		if ([...bars.map(({ chance }) => chance), rest].some((chance) => compareFractions(chance, yMax) > 0)) return `draws "${preset.id}" above its scale`;
		// Both are reduced, and compareFractions would run past the safe integers on First six's.
		const left = subtractFractions(ONE, bars[bars.length - 1].total);
		if (left.numerator !== rest.numerator || left.denominator !== rest.denominator) return `has "${preset.id}", whose running total does not end at 1`;
	}
	return null;
}

/** A ramp climbs from 0 at the axis start to 1 at its end, so the axis holds the whole shape. */
function rampProblem({ stages }: CurveSetup, { id, shape }: ShapePreset, axis: ContinuousAxis): string | null {
	if (!stages.includes('running')) return null;
	return valueOf(shape.cdf(axis.from)) === 0 && valueOf(shape.cdf(axis.to)) === 1 ? null : `has "${id}", whose running total does not go from 0 to 1`;
}

/** Every preset's drawing on the scale, its tail where the axis ends, and μ ± σ inside the axis wherever the spread shows. */
function drawingProblem(setup: CurveSetup): string | null {
	const { axis, yMax, presets, controls } = setup;
	if (axis.kind !== 'continuous') return stairsDrawingProblem(setup);
	const stairs = presets.find(isStairsPreset);
	if (stairs) return `has "${stairs.id}", bars on a continuous axis`;
	for (const preset of shapePresets(presets)) {
		const { id, shape } = preset;
		const ramped = rampProblem(setup, preset, axis);
		if (ramped) return ramped;
		if (shape.tail() && compareFractions(shape.support[1], axis.to) !== 0) return `has presets whose tail starts at ${positionText(shape.support[1])}, but its axis ends at ${positionText(axis.to)}`;
		if (tallestDrawn(shape, axis) > toNumber(yMax)) return `draws "${id}" above its scale`;
		if (!controls.includes('spread')) continue;
		const [mean, variance] = [shape.mean(), shape.variance()];
		// Every curve's μ and σ² have closed forms (spec "Number formatting"), so the marks and their lines are exact.
		if (!mean.exact || !variance.exact) return `has "${id}", whose mean or variance is not exact`;
		if (!spreadInside(mean.value, variance.value, axis)) return `draws μ ± σ past its axis on "${id}"`;
	}
	return null;
}

/** `Read at` opens and lands on stops its slider reaches, and never opens on the reading Check sets while it shows. */
function readAtProblem({ axis, controls, stages, presets, opening, gate }: CurveSetup): string | null {
	if (!controls.includes('readAt')) return null;
	const openingPreset = presets.find((preset) => preset.id === opening.preset);
	if (!openingPreset) return null;
	const stops = readStopsOf(axis, openingPreset).length;
	if (!within(opening.readAt, stops)) return `opens on reading ${opening.readAt}, which its slider can't show`;
	const lost = presets.filter(isStairsPreset).find((preset) => !within(preset.readAt, readStopsOf(axis, preset).length));
	if (lost) return `has "${lost.id}" open on reading ${lost.readAt}, which its slider can't show`;
	if (!gate || !('readAt' in gate.onCheck)) return null;
	const { stage, readAt } = gate.onCheck;
	if (!stages.includes(stage)) return `has Check set the stage "${stage}", which it doesn't have`;
	if (!within(readAt, stops)) return `has Check set reading ${readAt}, which its slider can't reach`;
	return opening.readAt === readAt ? 'opens on the reading Check sets, so the opening gives it away' : null;
}

/** The chances to read back from rise between 0 and 1, and none is a level of the stairs, where the reading would run along a tread. */
function readBackProblem({ controls, readBack, presets }: CurveSetup): string | null {
	const drawn = controls.includes('readBack');
	if (!readBack) return drawn ? 'offers Read back from a chance with no chances to read' : null;
	if (!drawn) return 'has chances to read back but no Read back from a chance';
	const { chances, opening } = readBack;
	if (!within(opening, chances.length)) return `opens Read back on chance ${opening}, which is not on its list`;
	const outside = chances.find((chance) => chance.numerator <= 0 || compareFractions(chance, ONE) >= 0);
	if (outside) return `reads back from ${positionText(outside)}, which is not between 0 and 1`;
	if (chances.some((chance, index) => index > 0 && compareFractions(chance, chances[index - 1]) <= 0)) return 'lists its chances to read back out of order';
	const levels = presets.filter(isStairsPreset).flatMap(({ model }) => model.bars.map(({ total }) => total));
	const onLevel = chances.find((chance) => levels.some((level) => compareFractions(level, chance) === 0));
	return onLevel ? `reads back from ${positionText(onLevel)}, which is a level of its stairs` : null;
}

/** From and To open and land on stops their sliders reach, From never past To; the gate's own rules too. */
function stretchProblem(setup: CurveSetup): string | null {
	const { axis, gate, opening, controls } = setup;
	if (!controls.includes('from')) return null;
	const positions = stretchPositions(axis);
	if (!within(opening.from, positions.from) || !within(opening.to, positions.to) || opening.from > opening.to) return `opens on the stretch ${opening.from} to ${opening.to}, which its sliders can't show`;
	if (!gate) return null;
	if (!('from' in gate.onCheck)) return "has Check set a wait, which it has no slider for";
	const { from, to } = gate.onCheck;
	if (!within(from, positions.from)) return `has Check set From ${from}, which its slider can't reach`;
	if (!within(to, positions.to) || from > to) return `has Check set To ${to}, which its slider can't reach`;
	// A stretch that shows before Check must not open on the one Check reveals as the answer.
	if (gate.cover.kind !== 'all' && opening.from === from && opening.to === to) return 'opens on the stretch Check sets, which shows before Check';
	return null;
}

/** Every wait a stop with a stretch after it, in order, on a slider that reaches Check's; the opening is not Check's. */
function waitsProblem({ axis, waits, controls, opening, gate }: CurveSetup): string | null {
	const drawn = controls.includes('waited');
	if (!waits) return drawn ? 'offers Minutes already waited with no minutes to have waited' : null;
	if (!drawn) return 'has waits but no Minutes already waited slider';
	if (axis.kind !== 'continuous') return 'needs a continuous axis for its waits';
	const stops = stopsOf(axis);
	const offStop = waits.find((wait) => !stops.some((stop) => compareFractions(stop, wait) === 0));
	if (offStop) return `offers ${positionText(offStop)} minutes waited, which is not a stop`;
	if (waits.some((wait, index) => index > 0 && compareFractions(wait, waits[index - 1]) <= 0)) return 'lists its waits out of order';
	const tooLate = waits.find((wait) => compareFractions(wait, axis.to) >= 0);
	if (tooLate) return `offers ${positionText(tooLate)} minutes waited, which leave no stretch on its axis`;
	if (!within(opening.waited, waits.length)) return `opens on wait ${opening.waited}, which its slider can't show`;
	if (!gate) return null;
	if (!('waited' in gate.onCheck)) return 'has Check set From and To, which it has no sliders for';
	if (!within(gate.onCheck.waited, waits.length)) return `has Check set wait ${gate.onCheck.waited}, which its slider can't reach`;
	return opening.waited === gate.onCheck.waited ? 'opens on the wait Check sets, which shows before Check' : null;
}

/** Every curve, outline and lump after every wait, before and after Check, on the scale. */
function waitedDrawingProblem({ axis, waits, presets, yMax }: CurveSetup): string | null {
	if (!waits || axis.kind !== 'continuous') return null;
	for (const { shape } of shapePresets(presets)) {
		for (const wait of waits) {
			for (const revealed of [false, true]) {
				const { gone, left, startOutline, lump } = waitedView(shape, axis, wait, revealed);
				const tallest = Math.max(lump / toNumber(axis.step), ...[...gone, ...left, ...(startOutline ?? [])].map(([, height]) => height));
				if (tallest > toNumber(yMax)) return `draws the curve after ${positionText(wait)} minutes waited above its scale`;
			}
		}
	}
	return null;
}

/** The counts the sliders reach keep every height exact and on the scale; Check lands on one of them, and not on the opening. */
function flipsProblem({ flips, controls, gate, yMax }: CurveSetup): string | null {
	const sliders = ['heads', 'tails'] as const;
	const drawn = sliders.find((slider) => controls.includes(slider));
	if (flips === null) return drawn ? `offers "${drawn}" with no flips to count` : null;
	const missing = sliders.find((slider) => !controls.includes(slider));
	if (missing) return `has flips to count but no "${missing}" slider`;
	if (!Number.isInteger(flips) || flips < 1) return `counts to ${flips} flips each, which is no count to add`;
	const most = BETA_EXACT_LIMIT / 2;
	if (flips + 1 > most) return `counts to ${flips} flips each, past Beta(${most}, ${most}), the last with exact heights`;
	const counts = Array.from({ length: flips + 1 }, (_, count) => count);
	for (const heads of counts) {
		for (const tails of counts) {
			const peak = beliefAfter(heads, tails).peak();
			if (peak && valueOf(peak.height) > toNumber(yMax)) return `draws the curve after ${heads} heads and ${tails} tails above its scale`;
		}
	}
	if (!gate) return null;
	if (!('heads' in gate.onCheck)) return 'has Check set something other than its flips';
	const { heads, tails } = gate.onCheck;
	if (![heads, tails].every((count) => within(count, flips + 1))) return `has Check set ${heads} heads and ${tails} tails, which its sliders can't reach`;
	return heads === 0 && tails === 0 ? 'opens on the counts Check sets, so the opening gives them away' : null;
}

/** Throws, naming the setup and its first problem; returns the setup when every reachable state is sound. */
export function validateCurveSetup(setup: CurveSetup): CurveSetup {
	validateCurveAxis(setup.axis, setup.id);
	const problem = controlsProblem(setup) ?? stagesProblem(setup) ?? presetsProblem(setup) ?? drawingProblem(setup) ?? gridlinesProblem(setup) ?? curveGateProblem(setup) ?? readAtProblem(setup) ?? readBackProblem(setup) ?? stretchProblem(setup) ?? waitsProblem(setup) ?? waitedDrawingProblem(setup) ?? flipsProblem(setup);
	if (problem) throw new Error(`DistributionCurve: setup "${setup.id}" ${problem}.`);
	return setup;
}

for (const setup of Object.values(CURVE_SETUPS)) validateCurveSetup(setup);

export const getCurveSetup = (id: CurveSetupId): CurveSetup => CURVE_SETUPS[id];
